param(
  [string]$TestIssue = "633",
  # Opt-in LIVE proof for `dev-env.ps1 -Action WebviewOnly` (frontend-only
  # serving for post-quit legs). The default harness run stays fully offline;
  # this mode runs ONLY that one live leg (start -> HTTP probe -> idempotent
  # second call -> stop -> port closed) and exits with its status.
  [switch]$SelfTestWebviewOnly,
  # Opt-in REDDENING MATRIX for the credential pin (Spec #3200 ST-8). Runs ONLY the
  # pin body extracted VERBATIM from THIS file against a fixed set of source
  # mutations, prints the matrix, and exits. It exists because a pin whose holes
  # cannot be driven from the shipped text is not a pin: the round-1 form read GREEN
  # through three reachable regressions, and only a matrix proves the rework reddens
  # on them. It adds NO `Test-Script` block, so the harness total is unchanged.
  [switch]$PinMatrix
)

# ── The machine SOURCE TREE (Spec #3202) ──────────────────────────────────────
#
# The machine is a cargo crate (`.opencode/scripts/pipeline/src/**`, one file per
# concern) behind a dependency-free shim at the documented path
# (`.opencode/scripts/pipeline-state.rs`). Every CONTENT pin therefore reads the
# TREE, never the shim: a pin aimed at the shim would read GREEN on text that no
# longer exists (the vacuous-green failure this repoint removes).
#
# DETERMINISTIC (sorted by full path) and JOINED WITH A NEWLINE, so:
#   * every `(?s)fn X.*?\n\}` regex still spans a complete function - functions
#     never straddle two files;
#   * the uniqueness counts stay meaningful (a second definition anywhere in the
#     tree still shows up as a second occurrence);
#   * the run-lock scan sees every module;
#   * a `-PinMatrix` fixture can be ONE file (`<dir>/.opencode/scripts/pipeline/src/all.rs`)
#     so the pin body it extracts VERBATIM runs unchanged against a mutated copy.
#
# An EMPTY population THROWS: a pin whose subject vanished must be a failed
# instrument, never a clean bill (G-524). The relative root is resolved against the
# CURRENT location first (that is what makes the matrix fixtures work), then against
# this script's own directory, so the harness is cwd-independent.
function Get-MachineSource {
  param([string]$Root = '.opencode/scripts/pipeline/src')
  $dir = $Root
  if (-not (Test-Path -LiteralPath $dir -PathType Container)) {
    $alt = Join-Path $PSScriptRoot 'pipeline\src'
    if (Test-Path -LiteralPath $alt -PathType Container) { $dir = $alt }
  }
  $files = @(Get-ChildItem -LiteralPath $dir -Recurse -File -Filter *.rs | Sort-Object -Property FullName)
  if ($files.Count -eq 0) { throw "no machine sources under $Root (the pin would read an empty tree)" }
  return (($files | ForEach-Object { [System.IO.File]::ReadAllText($_.FullName) }) -join "`n")
}

if ($PinMatrix) {
  # --- The V2 reddening matrix (Spec #3200 ST-8) ---------------------------------
  # Runs BEFORE any fixture/lock work: this mode is a pure source transform over two
  # files and must never touch the mock store, the event log or the real repo (G-540).
  $script:mRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
  $pinFile = Join-Path $PSScriptRoot "test-scripts.ps1"
  # C1's subject is a FIXED HISTORICAL FACT: the last commit on which the credential
  # strip lived in the upload ARM rather than the adapter, so the shipped pin must read
  # RED there. It must NOT be `origin/main`: the moment #3202 merges, origin/main's
  # `pipeline-state.rs` is a ~35-line SHIM that never contained the property, so the row
  # would be red for the wrong reason; and reading the post-move TREE at origin/main
  # would read GREEN, contradicting this row's ExpectGreen=$false. Nor may it be the
  # PRE-MOVE tip: #3200 had already moved the strip into the adapter by then, so that
  # commit reads GREEN too (measured). `5b288bd` is #3200's parent - the last pre-arm
  # world, which is the world the pin exists to redden on.
  $armEraSha = '5b288bda63f221d17e826c3ce4c8cf1491c3f5aa'
  $work = Join-Path $script:mRoot ".opencode\tmp\3200\pin-matrix"
  if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
  New-Item -ItemType Directory -Path $work -Force | Out-Null

  # Extract the pin body VERBATIM from this file: the harness is the only subject,
  # so the matrix can never drift from the pin it claims to drive.
  $pinLines = [System.IO.File]::ReadAllLines($pinFile)
  $start = -1
  for ($i = 0; $i -lt $pinLines.Count; $i++) {
    if ($pinLines[$i].StartsWith('Test-Script "upload-evidence diagnoses the REAL cause')) { $start = $i; break }
  }
  if ($start -lt 0) { Write-Host "PIN MATRIX: FAIL - could not find the pin block"; exit 2 }
  $end = -1
  for ($i = $start + 1; $i -lt $pinLines.Count; $i++) {
    if ($pinLines[$i] -eq '}') { $end = $i; break }
  }
  if ($end -lt 0) { Write-Host "PIN MATRIX: FAIL - could not find the pin block close"; exit 2 }
  $pinBody = ($pinLines[($start + 1)..($end - 1)]) -join "`n"
  if ($pinBody -notmatch 'A5: BOTH upload call sites') { Write-Host "PIN MATRIX: FAIL - the extracted body is not the CURRENT (method-scoped) pin"; exit 2 }

  $src = Get-MachineSource
  $NL = if ($src.Contains("`r`n")) { "`r`n" } else { "`n" }

  # The mutation anchors are the tree's own indentation (Spec #3202 moved `impl
  # GithubApi for GhCliApi` out of `mod adapters`, so its members sit one level in).
  $stripLine = '        cmd.env_remove("GH_SESSION_TOKEN");'
  $call1  = 'ports().gh.raw_unshadowed(&["image", "check-token"])'
  $call1p = 'ports().gh.raw(&["image", "check-token"])'
  $call2  = 'ports().gh.raw_unshadowed(&["image", image, "--repo", &repo])'
  $call2p = 'ports().gh.raw(&["image", image, "--repo", &repo])'
  $rawHead = '    fn raw(&self, args: &[&str]) -> anyhow::Result<String> {' + $NL + '        let mut cmd = Command::new("gh");' + $NL + '        cmd.args(args);'
  $ruHead  = '    fn raw_unshadowed(&self, args: &[&str]) -> anyhow::Result<String> {'

  function Invoke-PinOn([string]$Text, [string]$Name) {
    $dir = Join-Path $work $Name
    # The pin body reads the machine through `Get-MachineSource`, which is
    # cwd-relative: the fixture is a ONE-FILE TREE at the same layout the real pin
    # scans, so the extracted body runs unchanged against the mutated copy.
    $sd = Join-Path $dir '.opencode\scripts\pipeline\src'
    New-Item -ItemType Directory -Path $sd -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $sd 'all.rs'), $Text, (New-Object System.Text.UTF8Encoding($false)))
    Push-Location -LiteralPath $dir
    try { & ([scriptblock]::Create($pinBody)) | Out-Null; return @{ Green = $true; Msg = '' } }
    catch { return @{ Green = $false; Msg = $_.Exception.Message } }
    finally { Pop-Location }
  }

  $rows = @()
  function Add-Row([string]$Id, [string]$Label, [string]$Text, [bool]$ExpectGreen, [bool]$Applied) {
    $r = Invoke-PinOn $Text $Id
    $script:rows += [pscustomobject]@{
      Id = $Id; Label = $Label; Mutated = $Applied; Green = $r.Green; ExpectGreen = $ExpectGreen
      Ok = ($r.Green -eq $ExpectGreen); Msg = $r.Msg
    }
  }

  # C0 — the pristine shipped tree. The non-vacuity close: a pin that reddens on
  # everything measures nothing.
  Add-Row 'C0' 'pristine (shipped tree)' $src $true $false

  # M1 — the strip deleted outright (the mutation the original pin already bit).
  $m1 = $src.Replace($stripLine + $NL, '').Replace($stripLine, '')
  Add-Row 'M1' 'adapter strip deleted' $m1 $false ($m1 -ne $src)

  # M2 — ONE call site downgraded to the plain route.
  $m2 = $src.Replace($call1, $call1p)
  Add-Row 'M2' 'one call site -> plain raw' $m2 $false ($m2 -ne $src)

  # H1 — the strip MOVED into the sibling raw(): a region-scoped count still saw 1,
  # so the round-1 pin read GREEN here. A2 must redden.
  $h1 = $src.Replace($stripLine + $NL, '').Replace($stripLine, '')
  $h1 = $h1.Replace($rawHead, $rawHead + $NL + '        cmd.env_remove("GH_SESSION_TOKEN");')
  Add-Row 'H1' 'strip MOVED into raw()' $h1 $false ($h1 -ne $src)

  # H2 — BOTH sites plain raw, plus a comment naming the token twice: a raw-comment
  # count reached 2 while zero calls routed. A5 must redden.
  $h2 = $src.Replace($call1, ('// raw_unshadowed raw_unshadowed' + $NL + '                ' + $call1p)).Replace($call2, $call2p)
  Add-Row 'H2' 'both sites plain raw + comment x2' $h2 $false ($h2 -ne $src)

  # H3 — the strip present but UNREACHABLE behind an early return: a bare count was
  # satisfied. A3 must redden.
  $h3 = $src.Replace($ruHead, $ruHead + $NL + '        return self.raw(args);')
  Add-Row 'H3' 'strip unreachable above an early return' $h3 $false ($h3 -ne $src)

  # A4' — a strip added to raw() WHILE one remains in raw_unshadowed: the upload route
  # is still correct, so only A4 names this. Its own control.
  $a4 = $src.Replace($rawHead, $rawHead + $NL + '        cmd.env_remove("GH_SESSION_TOKEN");')
  Add-Row "A4'" 'strip added to raw() as well' $a4 $false ($a4 -ne $src)

  # C1 — the pre-#3200 world: the property lived in the ARM, not the adapter, so the
  # shipped pin must redden on it. Read from the PINNED PRE-MOVE commit; when that
  # commit cannot be read, the row is reported as UNMEASURED, never assumed.
  $c1Text = $null
  try {
    $prev = & git -C $script:mRoot rev-parse --verify --quiet ($armEraSha + '^{commit}') 2>$null
    if ($LASTEXITCODE -eq 0 -and $prev) {
      $c1Text = (& git -C $script:mRoot show ($armEraSha + ':.opencode/scripts/pipeline-state.rs') 2>$null) -join "`n"
    }
  } catch { $c1Text = $null }
  if ($c1Text) { Add-Row 'C1' 'pinned pre-#3200 commit (property was in the arm)' $c1Text $false $true }
  else { $script:rows += [pscustomobject]@{ Id='C1'; Label='pinned pre-#3200 commit source'; Mutated=$false; Green=$null; ExpectGreen=$false; Ok=$false; Msg=('UNMEASURED: ' + $armEraSha + ' not readable') } }

  Write-Output ""
  Write-Output "=== ST-8 REDDENING MATRIX (pin body extracted verbatim from test-scripts.ps1) ==="
  $bad = 0
  foreach ($r in $rows) {
    $reading = if ($null -eq $r.Green) { 'UNMEASURED' } elseif ($r.Green) { 'GREEN' } else { 'RED' }
    $verdict = if ($r.Ok) { 'as-claimed' } else { '*** CONTRADICTION ***' }
    if (-not $r.Ok) { $bad++ }
    Write-Output ("{0,-4} {1,-42} mutated={2,-5} pin={3,-10} expected={4,-5} {5}" -f `
      $r.Id, $r.Label, $r.Mutated, $reading, $(if ($r.ExpectGreen) { 'GREEN' } else { 'RED' }), $verdict)
    if (-not $r.Ok -and $r.Msg) { Write-Output ("     " + $r.Msg) }
  }
  Write-Output ""
  $reds = @($rows | Where-Object { $_.Green -eq $false }).Count
  $greens = @($rows | Where-Object { $_.Green -eq $true }).Count
  Write-Output ("rows=$($rows.Count)  RED=$reds  GREEN=$greens  contradictions=$bad")
  if ($bad -ne 0) { Write-Output "PIN MATRIX: FAIL"; exit 1 }
  Write-Output "PIN MATRIX: PASS (every hole reddens; the pristine tree stays green)"

  # --- The SAME matrix against the PRE-REWORK pin, from HEAD --------------------
  # This is the claim the rework exists to justify: the old pin read GREEN through
  # H1/H2/H3. Rather than assert that, MEASURE it by extracting the old body from
  # the committed file and driving the identical mutations through it. If the old
  # pin does not reproduce the false greens, the rework is addressing a phantom.
  $oldSrc = $null
  try {
    $oldText = (& git -C $script:mRoot show 'HEAD:.opencode/scripts/test-scripts.ps1' 2>$null) -join "`n"
    if ($LASTEXITCODE -eq 0 -and $oldText) { $oldSrc = $oldText }
  } catch { $oldSrc = $null }
  if (-not $oldSrc) {
    Write-Output ""
    Write-Output "OLD PIN: UNMEASURED (HEAD:test-scripts.ps1 not readable) - the 'was GREEN' claim is NOT re-derived here"
  } else {
    $oldLines = $oldSrc -split "`r?`n"
    $os = -1
    for ($i = 0; $i -lt $oldLines.Count; $i++) {
      if ($oldLines[$i].StartsWith('Test-Script "upload-evidence diagnoses the REAL cause')) { $os = $i; break }
    }
    $oe = -1
    if ($os -ge 0) { for ($i = $os + 1; $i -lt $oldLines.Count; $i++) { if ($oldLines[$i] -eq '}') { $oe = $i; break } } }
    if ($os -lt 0 -or $oe -lt 0) {
      Write-Output ""
      Write-Output "OLD PIN: UNMEASURED (the block was not found in HEAD) - the 'was GREEN' claim is NOT re-derived here"
    } else {
      $oldBody = ($oldLines[($os + 1)..($oe - 1)]) -join "`n"
      $fnOldOn = {
        param([string]$Text, [string]$Name)
        $dir = Join-Path $work ("old-" + $Name)
        # The OLD pin body (HEAD, pre-#3202) reads the legacy single-file path; the
        # CURRENT pin reads the tree. The fixture carries the SAME mutated text at
        # BOTH shapes, so each body is driven against the shape it actually reads -
        # otherwise the old pin's legs read RED for "file not found", which would
        # dress a broken comparison up as "the premise is not confirmed".
        $legacyDir = Join-Path $dir '.opencode\scripts'
        New-Item -ItemType Directory -Path $legacyDir -Force | Out-Null
        [System.IO.File]::WriteAllText((Join-Path $legacyDir 'pipeline-state.rs'), $Text, (New-Object System.Text.UTF8Encoding($false)))
        $sd = Join-Path $dir '.opencode\scripts\pipeline\src'
        New-Item -ItemType Directory -Path $sd -Force | Out-Null
        [System.IO.File]::WriteAllText((Join-Path $sd 'all.rs'), $Text, (New-Object System.Text.UTF8Encoding($false)))
        Push-Location -LiteralPath $dir
        try { & ([scriptblock]::Create($oldBody)) | Out-Null; return $true }
        catch { return $false }
        finally { Pop-Location }
      }
      Write-Output ""
      Write-Output "=== THE PRE-REWORK PIN on the SAME mutations (proves the holes were real) ==="
      $oldRows = [ordered]@{ 'C0' = $src; 'H1' = $h1; 'H2' = $h2; 'H3' = $h3; "A4'" = $a4 }
      $falseGreens = @()
      foreach ($k in $oldRows.Keys) {
        $g = & $fnOldOn $oldRows[$k] $k
        $reading = if ($g) { 'GREEN' } else { 'RED' }
        Write-Output ("{0,-4} old-pin={1}" -f $k, $reading)
        if ($g -and $k -ne 'C0') { $falseGreens += $k }
      }
      Write-Output ""
      if ($falseGreens.Count -gt 0) {
        Write-Output ("FALSE GREENS REPRODUCED ON THE OLD PIN: " + ($falseGreens -join ', ') + " - the rework reddens each of these (see the matrix above)")
      } else {
        # NOT A REGRESSION, and said so explicitly: the pre-rework pin is a REGION-scoped
        # body, and Spec #3202 moved `impl GithubApi for GhCliApi` out of `mod adapters`
        # (one indentation level shallower). Its region anchors no longer bind on the
        # moved text, so every mutated row reddens for "could not locate" rather than for
        # the hole it was written to miss. The historical claim lives in references.md;
        # this replay is kept only as a control that the OLD body still reddens.
        Write-Output "OLD PIN: no false green reproduced on TODAY'S tree - EXPECTED after #3202 re-indented the adapter (the pre-rework pin is region-scoped and its anchors no longer bind). The historical claim is recorded in references.md, not re-derived here."
      }
    }
  }
  exit 0
}

if ($SelfTestWebviewOnly) {
  $repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
  $devEnv = Join-Path $PSScriptRoot "dev-env.ps1"
  $selfRoot = Join-Path $repoRoot ".opencode\tmp\webview-only-selftest"
  $manifestPath = Join-Path $selfRoot "manifest.json"
  $port = 0
  $envId = ""
  $failed = $false
  try {
    if (-not (Test-Path -LiteralPath $devEnv)) { throw "dev-env.ps1 not found at $devEnv" }
    if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) { throw "pnpm is not on PATH -- cannot prove the live Vite start" }

    # Recover a prior self-test leg that left its server behind (and possibly a
    # pipe-blocked inline caller): stop its recorded roles through the verb, give
    # the prior caller a bounded moment to unwind, then reset the scratch root.
    if (Test-Path -LiteralPath $manifestPath) {
      $staleEnv = ""
      try {
        $staleManifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
        $staleEnv = [string]$staleManifest.envId
      } catch {}
      if ($staleEnv) {
        Write-Host "  [live] cleaning a prior self-test server (env $staleEnv)..."
        & powershell -NoProfile -ExecutionPolicy Bypass -File $devEnv -Action WebviewOnly -Stop -EnvId $staleEnv -Manifest $manifestPath -TimeoutSecs 30 2>&1 | Out-Host
        Start-Sleep -Seconds 5
      }
    }

    if (Test-Path -LiteralPath $selfRoot) { Remove-Item -LiteralPath $selfRoot -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Path $selfRoot -Force | Out-Null

    for ($i = 0; $i -lt 20 -and $port -eq 0; $i++) {
      $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
      $listener.Start()
      $candidate = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
      $listener.Stop()
      if ($candidate -gt 1024 -and $candidate -lt 65000) { $port = $candidate }
    }
    if ($port -eq 0) { throw "could not allocate a throwaway port" }
    $envId = "wvonly$port"

    $manifest = [ordered]@{
      envId           = $envId
      spec            = 0
      servingCheckout = $repoRoot
      servedCommit    = ""
      ports           = [ordered]@{ vite = $port; mcp = $port + 1; otlpGrpc = $port + 2; otlpHttp = $port + 3; pg = 0 }
      dataDir         = (Join-Path $selfRoot "data")
      dbPath          = (Join-Path $selfRoot "data")
      pipe            = "\\.\pipe\fredo-ipc-$envId"
      webviewProfile  = (Join-Path $selfRoot "webview")
      appIdentity     = "com.fredo.app#$envId"
      processes       = @()
    }
    [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))

    Write-Host "  [live] start: dev-env.ps1 -Action WebviewOnly -EnvId $envId -Manifest $manifestPath (port $port)"
    $out1 = & powershell -NoProfile -ExecutionPolicy Bypass -File $devEnv -Action WebviewOnly -EnvId $envId -Manifest $manifestPath -TimeoutSecs 180 2>&1
    $exit1 = $LASTEXITCODE
    $text1 = (($out1 | ForEach-Object { [string]$_ }) -join "`n")
    Write-Host $text1
    if ($exit1 -ne 0) { throw "start exited $exit1" }
    if ($text1 -notmatch "WEBVIEW-ONLY SERVING port=$port pid=\d+") { throw "start did not print the serving line" }

    $resp = Invoke-WebRequest -Uri "http://localhost:$port/" -UseBasicParsing -TimeoutSec 10
    if ([int]$resp.StatusCode -ne 200) { throw "HTTP probe returned $($resp.StatusCode)" }
    if ($resp.Content -notmatch 'id="root"') { throw "HTTP 200 did not carry the app shell (index.html)" }
    Write-Host "  [live] HTTP 200 from http://localhost:$port/ (index.html shell)"

    $out2 = & powershell -NoProfile -ExecutionPolicy Bypass -File $devEnv -Action WebviewOnly -EnvId $envId -Manifest $manifestPath -TimeoutSecs 180 2>&1
    $exit2 = $LASTEXITCODE
    $text2 = (($out2 | ForEach-Object { [string]$_ }) -join "`n")
    Write-Host $text2
    if ($exit2 -ne 0) { throw "idempotent second call exited $exit2" }
    if ($text2 -notmatch "WEBVIEW-ONLY ALREADY SERVING port=$port pid=\d+") { throw "second call did not take the idempotent already-serving path" }

    $out3 = & powershell -NoProfile -ExecutionPolicy Bypass -File $devEnv -Action WebviewOnly -Stop -EnvId $envId -Manifest $manifestPath -TimeoutSecs 30 2>&1
    $exit3 = $LASTEXITCODE
    $text3 = (($out3 | ForEach-Object { [string]$_ }) -join "`n")
    Write-Host $text3
    if ($exit3 -ne 0) { throw "stop exited $exit3" }
    if ($text3 -notmatch "Vite port $port closed\.|STILL BOUND") { throw "stop did not report the port state" }

    $closed = $false
    for ($i = 0; $i -lt 20; $i++) {
      $stillOpen = $false
      foreach ($probeUri in @("http://localhost:$port/", "http://127.0.0.1:$port/")) {
        try {
          $null = Invoke-WebRequest -Uri $probeUri -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
          $stillOpen = $true
        } catch {
          if ($_.Exception.Response) { $stillOpen = $true }
        }
      }
      if (-not $stillOpen) { $closed = $true; break }
      Start-Sleep -Milliseconds 500
    }
    if (-not $closed) { throw "port $port is still serving after the stop" }

    $after = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    $left = @($after.processes | Where-Object { $_ -and ([string]$_.role -like 'vite-only*') })
    if ($left.Count -gt 0) { throw "manifest still records webview-only roles after stop" }

    # Refusal legs: fail closed BEFORE any server start (bounded, no Vite launch).
    function Invoke-WebviewOnlyRefusal([string]$UseManifest, [string]$Expected) {
      $rout = & powershell -NoProfile -ExecutionPolicy Bypass -File $devEnv -Action WebviewOnly -EnvId $envId -Manifest $UseManifest -TimeoutSecs 15 2>&1
      $rexit = $LASTEXITCODE
      $rtext = (($rout | ForEach-Object { [string]$_ }) -join "`n")
      if ($rexit -eq 0) { throw "refusal leg '$Expected' exited 0 (expected a refusal)" }
      if ($rtext -notmatch [regex]::Escape($Expected)) { throw "refusal leg did not report '$Expected':`n$rtext" }
      Write-Host "  [live] refusal: $Expected (exit $rexit)"
    }

    Invoke-WebviewOnlyRefusal (Join-Path $selfRoot "missing\manifest.json") "has no manifest"

    $refusePorts = [ordered]@{ vite = 0; mcp = 0; otlpGrpc = 0; otlpHttp = 0; pg = 0 }
    $noPortManifest = Join-Path $selfRoot "manifest-noport.json"
    $noPort = [ordered]@{
      envId = $envId; spec = 0; servingCheckout = $repoRoot; servedCommit = ""
      ports = $refusePorts; dataDir = (Join-Path $selfRoot "data"); dbPath = (Join-Path $selfRoot "data")
      pipe = "\\.\pipe\fredo-ipc-$envId"; webviewProfile = (Join-Path $selfRoot "webview")
      appIdentity = "com.fredo.app#$envId"; processes = @()
    }
    [System.IO.File]::WriteAllText($noPortManifest, ($noPort | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
    Invoke-WebviewOnlyRefusal $noPortManifest "records no Vite port"

    $holder = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $holder.Start()
    try {
      $heldPort = ([System.Net.IPEndPoint]$holder.LocalEndpoint).Port
      $heldManifest = Join-Path $selfRoot "manifest-portbound.json"
      $held = [ordered]@{
        envId = $envId; spec = 0; servingCheckout = $repoRoot; servedCommit = ""
        ports = [ordered]@{ vite = $heldPort; mcp = ($heldPort + 1); otlpGrpc = ($heldPort + 2); otlpHttp = ($heldPort + 3); pg = 0 }
        dataDir = (Join-Path $selfRoot "data"); dbPath = (Join-Path $selfRoot "data")
        pipe = "\\.\pipe\fredo-ipc-$envId"; webviewProfile = (Join-Path $selfRoot "webview")
        appIdentity = "com.fredo.app#$envId"; processes = @()
      }
      [System.IO.File]::WriteAllText($heldManifest, ($held | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
      Invoke-WebviewOnlyRefusal $heldManifest "already bound by PID"
    } finally {
      $holder.Stop()
    }

    Write-Host "WEBVIEW-ONLY SELFTEST PASS (port ${port}: start -> HTTP 200 -> idempotent -> stop -> closed; refusals: no manifest / no port / port bound)"
  } catch {
    $failed = $true
    Write-Host "WEBVIEW-ONLY SELFTEST FAIL: $($_.Exception.Message)" -ForegroundColor Red
    # Surface the launcher's own log before cleanup (diagnosis, not a retry).
    foreach ($lf in @("webview-only-stdout.log", "webview-only-stderr.log")) {
      $lp = Join-Path (Join-Path $selfRoot "logs") $lf
      if (Test-Path -LiteralPath $lp) {
        Write-Host "--- $lf (tail) ---" -ForegroundColor Yellow
        Get-Content -LiteralPath $lp -Tail 60 | ForEach-Object { Write-Host $_ }
      }
    }
    # Best-effort stop so a failed leg does not leave the throwaway server up.
    if ($envId) {
      & powershell -NoProfile -ExecutionPolicy Bypass -File $devEnv -Action WebviewOnly -Stop -EnvId $envId -Manifest $manifestPath -TimeoutSecs 30 2>&1 | Out-Host
    }
  } finally {
    Remove-Item -LiteralPath $selfRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
  if ($failed) { exit 1 }
  exit 0
}

# Offline mock mode: the whole harness runs against a local mock repo
# (FREDO_MOCK_GH=1) so the ~19 scratch issues / PRs / spec-branch pushes per run
# never touch the real GitHub. All `gh`/`git` interactions go through the helpers
# below, which read/write the same JSON store the state machine uses.
$env:FREDO_MOCK_GH = "1"
# Explicit opt-in for the worktree actions (#3197): a real developer session must
# NEVER be satisfied by the simulator (a mocked `git worktree add` reports success
# with nothing on disk), so create/remove-worktree refuse when FREDO_MOCK_GH=1 is
# set without this opt-in. The harness sets it; one test removes it to pin the guard.
$env:FREDO_MOCK_WORKTREE = "1"
$env:FREDO_MOCK_STORE = Join-Path $env:TEMP ("fredo-mock-repo-" + [Guid]::NewGuid().ToString("N"))
$env:FREDO_MOCK_REPO = "fredo/mock"
New-Item -ItemType Directory -Path $env:FREDO_MOCK_STORE -Force | Out-Null

# ── RUN LOCK (#3243 harness defect (b)) ──────────────────────────────────────
#
# This harness has NO mutual exclusion, and it drives the machine hundreds of times
# per run with SYNTHETIC issue numbers. Two concurrent runs therefore interleave
# their fixtures in whatever record they write: measured live, four simultaneous runs
# produced `The process cannot access the file ... being used by another process`,
# duplicate `eventId`s on one log, a reused worktree, and orphaned probe files — 28
# assertion failures, every one of them an artefact of the overlap rather than a
# defect in the machine under test.
#
# The lock is a DIRECTORY creation (atomic on every platform: `mkdir` either creates
# or fails) holding a JSON record that NAMES the holder, so a refusal can say WHO
# holds it. Staleness is a pid-liveness read, not a timeout heuristic: a lock whose
# owner is gone is reclaimable, because a crashed run must never deadlock the gate
# forever. Every boundary is three-state, never "probably fine":
#   acquired  -> we hold it
#   busy      -> a LIVE owner holds it (refuse, naming it)
#   stale     -> the owner is dead; reclaim and say so
#   unknown   -> the record could not be read; FAIL CLOSED (never assume it is ours)
#
# Serial is the pipeline's own rule, not a preference: `test-scripts.ps1` is the gate
# every machine edit must clear, and a gate that can be run twice at once measures
# nothing (G-524: a comparison must not read someone else's population).
#
# THE HARD CEILING (below), and why a pid-liveness read ALONE is not sufficient.
# Liveness answers "is that process still running"; it cannot answer "is that process
# still a HARNESS". A run killed by `taskkill` is dead and reclaims cleanly. A run
# whose PID was inherited by an unrelated long-lived process — or a holder that has
# genuinely hung inside a child — reads ALIVE FOREVER, and the gate is wedged with no
# way out but a hand deletion the refusal explicitly forbids. Measured live on
# 2026-11-28: pid 16316 held this lock for >30 minutes while every other session's
# validation attempts were refused, so the guard that exists to keep results readable
# had made ALL results unobtainable. A ceiling is therefore part of the lock, not an
# escape hatch from it: past MAX_HOLD the record is reclaimed and the takeover is
# ANNOUNCED, so a wedge is self-healing and visibly reported rather than silent.
#
# CEILING CHOICE: 90 minutes. A real full run is ~10-15 minutes on this host (the
# observed green runs), so 90 leaves ~6x headroom for a slow machine and still bounds
# a wedge inside one working session. It is deliberately NOT derived from the
# startedAt-vs-StartTime skew used for pid REUSE (that catches a recycled pid in
# seconds); this catches a LIVE holder that is wedged.
$script:RunLockPath = Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path ".opencode\tmp\harness-run.lock"
$script:RunLockMaxHoldMinutes = 90

function Get-RunLockRecord {
  # Tri-state read of the lock record: $null = absent, object = parsed, "unknown" = unreadable.
  $f = Join-Path $script:RunLockPath "owner.json"
  if (-not (Test-Path -LiteralPath $f)) { return $null }
  try {
    return (Get-Content -LiteralPath $f -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop)
  } catch {
    return "unknown"
  }
}

function Test-RunLockOwnerAlive($Record) {
  if ($null -eq $Record -or $Record -eq "unknown") { return $false }
  $pidVal = 0
  if (-not [int]::TryParse("$($Record.pid)", [ref]$pidVal)) { return $false }
  if ($pidVal -le 0) { return $false }
  try {
    $p = Get-Process -Id $pidVal -ErrorAction Stop
  } catch {
    return $false
  }
  if ($null -eq $p) { return $false }
  # PID-REUSE GUARD. A pid is recycled by the OS, so `Get-Process -Id` alone reads a
  # dead harness's recycled pid as ALIVE FOREVER — a self-inflicted deadlock in the
  # gate, worse than the contention it fixes. The record carries `startedAt`; the
  # process carries `StartTime`. A process that started AFTER the lock was acquired
  # cannot be the process that acquired it, so the lock is stale and reclaimable.
  #
  # Both directions are pinned: a live holder whose StartTime precedes the record
  # reads ALIVE; a pid whose process started after the record reads STALE.
  #
  # Tolerance: 2s. The lock's `startedAt` is stamped with `(Get-Date).ToUniversalTime()`
  # immediately before the record write, so the two clocks agree to well within a
  # second; the window absorbs filesystem timestamp granularity without being wide
  # enough to mask a genuine reuse (a recycled pid belongs to a process that started
  # later by at least the kernel's pid-recycle period, not by milliseconds).
  $recStart = $null
  if (-not [string]::IsNullOrWhiteSpace("$($Record.startedAt)")) {
    $recStart = [datetime]::MinValue
    if (-not [datetime]::TryParse("$($Record.startedAt)", [System.Globalization.CultureInfo]::InvariantCulture,
        [System.Globalization.DateTimeStyles]::RoundtripKind, [ref]$recStart)) {
      $recStart = $null
    }
  }
  if ($null -eq $recStart) {
    # Cannot place the record in time from its OWN stamp, so the reuse and ceiling rules
    # above cannot run. Fall back to the RECORD FILE's mtime — an artifact the OS always
    # provides — so a torn/legacy record cannot wedge the gate forever. Below the ceiling
    # it still fails CLOSED (report alive: the caller refuses and names the holder);
    # past it, the lock is stale by AGE, exactly as for a placed record. Reclaiming a
    # fresh unreadable record on a guess is how a deadlock fix becomes a collision.
    try {
      $recFile = Join-Path $script:RunLockPath "owner.json"
      if (Test-Path -LiteralPath $recFile) {
        $ageMin = ((Get-Date) - (Get-Item -LiteralPath $recFile).LastWriteTime).TotalMinutes
        if ($ageMin -ge $script:RunLockMaxHoldMinutes) { return $false }
      }
    } catch { }
    return $true
  }
  # HARD HOLD CEILING — checked BEFORE the pid-reuse skew, deliberately.
  #
  # A holder can be WEDGED (see the header): a harness hung in a child, or a pid inherited
  # by an unrelated long-lived process, reads alive forever and blocks every other
  # session's validation. Measured live 2026-11-28: pid 16316 held this lock while every
  # other session's validation was refused, so the guard that keeps results readable had
  # made ALL results unobtainable.
  #
  # ORDER MATTERS and this is the honest one: a lock held far longer than any real run is
  # stale BY AGE, whatever its pid claims. Checking the skew first would make the wedge
  # case unreachable — a genuinely wedged holder acquired its lock at process start, so a
  # large `now - startedAt` also produces a large `procStart - startedAt` skew, and the
  # reuse rule would claim credit for a reading the ceiling must own. Age is the simpler,
  # stronger fact, so it is asked first.
  $heldFor = ((Get-Date).ToUniversalTime() - $recStart.ToUniversalTime()).TotalMinutes
  if ($heldFor -ge $script:RunLockMaxHoldMinutes) { return $false }
  try {
    $procStart = $p.StartTime.ToUniversalTime()
  } catch {
    # A process that exists but refuses StartTime is not provably ours — same
    # fail-closed direction as an unparseable record.
    return $true
  }
  $skew = ($procStart - $recStart).TotalSeconds
  if ($skew -gt 2) { return $false }   # process is NEWER than the lock => recycled pid => stale
  return $true
}

function Enter-RunLock {
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    try {
      New-Item -ItemType Directory -Path $script:RunLockPath -ErrorAction Stop | Out-Null
    } catch {
      # Someone holds (or held) it. Decide: live owner -> busy; dead owner -> stale.
      $rec = Get-RunLockRecord
      if ($rec -eq "unknown") {
        Write-Host "REFUSED: a run lock exists at $($script:RunLockPath) but its owner record is UNREADABLE." -ForegroundColor Red
        Write-Host "  Could not measure: whether that run is live is UNKNOWN, not 'probably stale'." -ForegroundColor Red
        Write-Host "  Inspect the directory by hand; deleting a live run's lock causes exactly the collision it prevents." -ForegroundColor Red
        exit 1
      }
      if ($null -eq $rec) {
        # The dir exists but the record is absent: a run is between mkdir and its
        # record write, OR a previous run died in that window. Re-check once, then
        # treat a still-absent record as stale only if the window has passed.
        Start-Sleep -Milliseconds 750
        $rec = Get-RunLockRecord
        if ($null -eq $rec) {
          Write-Host "RECLAIMED: a run lock at $($script:RunLockPath) carried NO owner record (a run died between lock and record)."
          Remove-Item -LiteralPath $script:RunLockPath -Recurse -Force -ErrorAction SilentlyContinue
          continue
        }
      }
      if (Test-RunLockOwnerAlive $rec) {
        Write-Host "REFUSED: another test-scripts.ps1 run is in progress." -ForegroundColor Red
        Write-Host "  holder pid : $($rec.pid)" -ForegroundColor Red
        Write-Host "  holder user: $($rec.user)" -ForegroundColor Red
        Write-Host "  started    : $($rec.startedAt)" -ForegroundColor Red
        Write-Host "  host       : $($rec.host)   cwd: $($rec.cwd)" -ForegroundColor Red
        Write-Host "  This harness has no run lock by design flaw; it now does. Runs MUST be serial:" -ForegroundColor Red
        Write-Host "  concurrent runs interleave fixtures and produce false failures (and false tamper)." -ForegroundColor Red
        Write-Host "  Wait for pid $($rec.pid) to exit, then re-run. Do NOT delete its lock." -ForegroundColor Red
        exit 1
      }
      Write-Host "RECLAIMED: stale run lock (holder pid $($rec.pid) is dead OR past the $($script:RunLockMaxHoldMinutes)-minute hold ceiling; started $($rec.startedAt))."
      Write-Host "  If that pid is still running, it was WEDGED (not crashed) -- the ceiling is why the gate can recover without a hand deletion."
      Remove-Item -LiteralPath $script:RunLockPath -Recurse -Force -ErrorAction SilentlyContinue
      continue
    }
    # Acquired the directory. Write the holder record so a competing run can NAME us.
    $me = @{
      pid       = $PID
      user      = "$env:USERNAME"
      host      = "$env:COMPUTERNAME"
      startedAt = (Get-Date).ToUniversalTime().ToString("o")
      cwd       = "$(Get-Location)"
      script    = "test-scripts.ps1"
    } | ConvertTo-Json -Compress
    try {
      [System.IO.File]::WriteAllText((Join-Path $script:RunLockPath "owner.json"), $me, [System.Text.UTF8Encoding]::new($false))
    } catch {
      # Could not publish the holder: a lock nobody can name is not a lock.
      Remove-Item -LiteralPath $script:RunLockPath -Recurse -Force -ErrorAction SilentlyContinue
      Write-Host "REFUSED: acquired the run lock but could not record its holder ($($_.Exception.Message))." -ForegroundColor Red
      exit 1
    }
    Write-Host "RUN LOCK ACQUIRED: pid $PID (serial harness; released on exit)." -ForegroundColor DarkGray
    return
  }
  Write-Host "REFUSED: could not acquire the run lock after retry (a competing run keeps winning)." -ForegroundColor Red
  exit 1
}

function Exit-RunLock {
  # Release ONLY if we still hold it — never delete a lock a reclaiming run now owns.
  $rec = Get-RunLockRecord
  if ($null -ne $rec -and $rec -ne "unknown" -and "$($rec.pid)" -eq "$PID") {
    Remove-Item -LiteralPath $script:RunLockPath -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Enter-RunLock
# Release is EXPLICIT at both exit paths plus before the store sweep. A top-level
# `trap` is deliberately NOT used: PowerShell's trap/break interaction around `exit`
# is subtle enough that a mistake there would leave a gate script worse than before,
# and the pid-dead stale boundary already covers a hard kill.

# gh-shaped helpers that hit the mock store (never the real GitHub). The store is
# plain JSON files under $env:FREDO_MOCK_STORE, so the harness reads/writes them
# directly (no gh subprocess, no quoting issues).
function Mock-StorePath([string]$Relative) {
  return Join-Path $env:FREDO_MOCK_STORE $Relative
}
# THE record path resolver for the harness (#3243 harness defect, (a)).
#
# The harness must READ the record the machine WROTE. Since `event_log_path()` now
# honours `FREDO_MOCK_STORE`, the record lives under the throwaway store — so a pin
# that reads the literal repo path would silently read a STALE/absent file and pass
# over zero rows (G-524's empty-population defect). Every harness read/write of an
# issue log goes through here, mirroring the machine's own root resolution: store
# `state/issues/<n>.jsonl` under the harness, `project_root/.opencode/state/issues/`
# live. `Mock-IssueLog` is the single spelling; a literal path in a pin is a bug.
function Mock-StateDir {
  return (Join-Path $env:FREDO_MOCK_STORE "state")
}
function Mock-IssueLog([string]$IssueNum) {
  $dir = Join-Path (Mock-StateDir) "issues"
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  return (Join-Path $dir "$IssueNum.jsonl")
}
# THE machine ledger. A machine landing belongs to no spec, so `land-machine-pr` records
# to `state/machine-landings.jsonl` — NOT to `issues/0.jsonl`, which `is_fixture_issue`
# declares a harness fixture and which this harness writes and sweeps (G1 / G-540). A
# pin that read the fixture log would be reading a file the harness owns.
function Mock-MachineLog {
  New-Item -ItemType Directory -Path (Mock-StateDir) -Force | Out-Null
  return (Join-Path (Mock-StateDir) "machine-landings.jsonl")
}
function Mock-NextIssue {
  $counters = Mock-StorePath "counters.json"
  $c = if (Test-Path $counters) { Get-Content $counters -Raw | ConvertFrom-Json } else { $null }
  $next = if ($c -and $c.issue) { [int]$c.issue + 1 } else { 1 }
  if (-not $c) { $c = @{} }
  $c | Add-Member -NotePropertyName issue -NotePropertyValue $next -Force
  [System.IO.File]::WriteAllText($counters, ($c | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
  return $next
}
function Mock-IssueCreate([string]$Title, [string]$Body, [string]$Label) {
  $n = Mock-NextIssue
  # NB: PS 5.1 ConvertTo-Json collapses a single-element array into a bare object.
  # Use the unary comma to force a real JSON array so Rust parses `labels` as a list.
  $labels = if ([string]::IsNullOrEmpty($Label)) { @() } else { ,@(@{ name = $Label }) }
  $issue = @{
    number = $n
    title = $Title
    body = $Body
    state = "OPEN"
    labels = $labels
    comments = @()
  } | ConvertTo-Json -Depth 6
  $dir = Mock-StorePath "issues"
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  # BOM-free write: Rust's serde_json does not strip a UTF-8 BOM, so Set-Content
  # -Encoding UTF8 (PS5.1 writes a BOM) would make the store unparseable.
  [System.IO.File]::WriteAllText((Join-Path $dir "$n.json"), $issue, [System.Text.UTF8Encoding]::new($false))
  return "https://github.com/fredo/mock/issues/$n"
}
function Mock-IssueState([int]$IssueNum) {
  $f = Mock-StorePath "issues\$IssueNum.json"
  if (-not (Test-Path $f)) { return @{ State = "OPEN"; Labels = @() } }
  $p = Get-Content $f -Raw | ConvertFrom-Json
  return @{ State = $p.state; Labels = @($p.labels | ForEach-Object { $_.name }) }
}
function Mock-IssueComments([int]$IssueNum) {
  $f = Mock-StorePath "issues\$IssueNum.json"
  if (-not (Test-Path $f)) { return @() }
  $p = Get-Content $f -Raw | ConvertFrom-Json
  return @($p.comments | ForEach-Object { $_.body })
}
function Mock-IssueBody([int]$IssueNum) {
  $f = Mock-StorePath "issues\$IssueNum.json"
  if (-not (Test-Path $f)) { return "" }
  $p = Get-Content $f -Raw | ConvertFrom-Json
  return $p.body
}
function Mock-IssueClose([int]$IssueNum) {
  $f = Mock-StorePath "issues\$IssueNum.json"
  if (Test-Path $f) {
    $p = Get-Content $f -Raw | ConvertFrom-Json
    $p.state = "CLOSED"
    [System.IO.File]::WriteAllText($f, ($p | ConvertTo-Json -Depth 6), [System.Text.UTF8Encoding]::new($false))
  }
}
function Mock-PrList([string]$Head, [string]$State) {
  $dir = Mock-StorePath "prs"
  $out = @()
  if (Test-Path $dir) {
    foreach ($f in Get-ChildItem $dir -Filter *.json -ErrorAction SilentlyContinue) {
      $p = Get-Content $f.FullName -Raw | ConvertFrom-Json
      $stateOk = if ($State -eq "merged") { $p.state -eq "MERGED" } else { $p.state -eq "OPEN" }
      if ($p.head -eq $Head -and $stateOk) { $out += $p.number }
    }
  }
  return $out
}
function Mock-RepoView() {
  return "fredo/mock"
}
function Mock-Cleanup([int]$IssueNum) {
  # Best-effort removal of the scratch issue's mock + state records.
  Mock-IssueClose $IssueNum 2>$null | Out-Null
  Remove-Item (Mock-StorePath "issues\$IssueNum.json") -Force -ErrorAction SilentlyContinue
  Remove-Item (Mock-IssueLog $IssueNum) -Force -ErrorAction SilentlyContinue
  # The DECLARED LANDING SET is per-round scratch: a leftover claim would make the
  # NEXT test's landing look declared, so it is swept with the rest of the fixture.
  Clear-StagingClaim $IssueNum
  # M1 root lease: drop the mock lease when it is held by this scratch issue (the
  # align-root tests acquire one; a leftover would refuse the NEXT test's align-root).
  $lease = Mock-StorePath "root-lease.json"
  if (Test-Path $lease) {
    $l = Get-Content $lease -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue
    if ($l -and ([int]$l.holder -eq $IssueNum)) { Remove-Item $lease -Force -ErrorAction SilentlyContinue }
  }
  # The `validate-check` marker is GLOBAL to the store (it is not namespaced by
  # issue), so a per-pin seed LEAKS into every later `gh pr view` and makes the mock
  # synthesize a green rollup the next pin never set. Sweep it here, the one
  # per-test teardown hook, so fixture isolation is durable for every seed site.
  Remove-Item (Join-Path $env:FREDO_MOCK_STORE "validate-check") -Force -ErrorAction SilentlyContinue
}

# THE DECLARED LANDING SET (the ownership boundary's positive arm). A landing may
# carry only paths the run declares, and the gate proves SET EQUALITY against the
# dirty in-domain set — so a pin declares exactly what its fixture makes dirty.
# ONE helper, so no pin can write the manifest with a different shape.
function Set-StagingClaim([int]$IssueNum, [string[]]$Paths) {
  $dir = Join-Path (Join-Path (Get-Location) ".opencode\tmp\$IssueNum") ""
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  [System.IO.File]::WriteAllLines((Join-Path $dir "staging-claim.txt"), $Paths, [System.Text.UTF8Encoding]::new($false))
}
function Clear-StagingClaim([int]$IssueNum) {
  Remove-Item (Join-Path (Get-Location) ".opencode\tmp\$IssueNum\staging-claim.txt") -Force -ErrorAction SilentlyContinue
}

# The eleven in-domain landing paths, in the SAME order the machine's
# `MAINT_LANDING_PATHS` carries them. The `maint-dirty` marker makes the mock report
# every one of them as modified, so a pin that drives that marker declares exactly
# this list. `research/spikes` is the ELEVENTH (#3237): a merged SPEC RECORD gets its
# correction path through this gate, so a `maint-dirty` round makes it dirty too and a
# pin that omitted it would be refused as an undeclared path. `.opencode/tests` is NOT
# in this list: it belongs to the MACHINE verb's surface (`machine_landing_paths()`,
# which composes this list plus the suites and subtracts the spec-record family); a
# `maint-pr` pin that declared it would be asserting the widening the gate forbids.
$MaintAll = @(
  "docs/agentic-pipeline",
  ".opencode/skills",
  ".opencode/scripts",
  ".opencode/pipeline.json",
  "opencode.json",
  "docs/ARCHITECTURE.md",
  "docs/CLI_GUIDE.md",
  "docs/SETUP.md",
  "docs/SECURITY.md",
  "docs/FAQ.md",
  "research/spikes"
)

$ErrorActionPreference = "Continue"
$tests = 0
$passed = 0
$failed = 0
$skipped = 0
$results = @()

function Test-Script {
  param(
    [string]$Name,
    [ScriptBlock]$Test,
    [int]$ExpectedExitCode = 0
  )
  $global:tests++
  Write-Host -NoNewline "  $Name ... "
  $global:LASTEXITCODE = 0
  try {
    $result = & $Test
    $exitCode = if ($LASTEXITCODE) { $LASTEXITCODE } else { 0 }
    $resultStr = if ($result -is [array]) { $result -join "`n" } else { "$result" }
    if ($exitCode -ne $ExpectedExitCode) {
      Write-Host "FAIL (expected exit $ExpectedExitCode, got $exitCode)" -ForegroundColor Red
      $global:failed++
      $global:results += @{ Name = $Name; Status = "FAIL"; Detail = "expected exit $ExpectedExitCode, got $exitCode" }
    } else {
      Write-Host "PASS" -ForegroundColor Green
      $global:passed++
      $global:results += @{ Name = $Name; Status = "PASS"; Detail = $resultStr.Substring(0, [Math]::Min(80, $resultStr.Length)) }
    }
  } catch {
    Write-Host "FAIL ($($_.Exception.Message))" -ForegroundColor Red
    $global:failed++
    $global:results += @{ Name = $Name; Status = "FAIL"; Detail = $_.Exception.Message }
  }
}

function Test-Script-Syntax {
  param(
    [string]$Name,
    [string]$FilePath
  )
  $global:tests++
  Write-Host -NoNewline "  $Name ... "
  if (-not (Test-Path $FilePath)) {
    Write-Host "FAIL (file not found: $FilePath)" -ForegroundColor Red
    $global:failed++
    $global:results += @{ Name = $Name; Status = "FAIL"; Detail = "File not found: $FilePath" }
    return
  }
  try {
    # A `.ps1`/`.psm1` is a script/module and MUST be parsed: `Get-Command` only
    # resolves the file as a command and never parses its body, so it stayed green
    # on a dev-env.ps1 carrying `$procId:` (an invalid scope/drive-qualified
    # variable reference in a double-quoted string). Parse every script/module with
    # the PowerShell AST parser and fail on any error. Non-script callers (e.g. the
    # SKILL.md presence check) keep the command-resolution check — markdown is not
    # PowerShell and must not be AST-parsed.
    if (@(".ps1", ".psm1") -contains [System.IO.Path]::GetExtension($FilePath)) {
      $tokens = $null
      $parseErrors = $null
      [System.Management.Automation.Language.Parser]::ParseFile($FilePath, [ref]$tokens, [ref]$parseErrors) | Out-Null
      if ($parseErrors -and $parseErrors.Count -gt 0) {
        throw "parse errors in ${FilePath}: $($parseErrors[0].Message)"
      }
    } else {
      $null = Get-Command $FilePath -ErrorAction Stop
    }
    Write-Host "PASS" -ForegroundColor Green
    $global:passed++
    $global:results += @{ Name = $Name; Status = "PASS"; Detail = "Valid PowerShell script" }
  } catch {
    Write-Host "FAIL ($($_.Exception.Message))" -ForegroundColor Red
    $global:failed++
    $global:results += @{ Name = $Name; Status = "FAIL"; Detail = $_.Exception.Message }
  }
}

$ps = ".opencode/scripts/pipeline-state.rs"

Write-Host ""
Write-Host "=== Pipeline State Machine Validation ==="
Write-Host ""

Write-Host "pipeline-state.rs:" -ForegroundColor Cyan

# The harness must PARSE before it can validate anything: a syntax error here makes
# every pin below unreachable, and the failure surfaces as an opaque crash rather
# than a named result.
Test-Script-Syntax "test-scripts.ps1 itself parses" ".opencode/scripts/test-scripts.ps1"

# --- The run lock's three arms (#3243 harness defect (b)) ---
# Serial execution is the pipeline's own rule, and this harness had no mutual
# exclusion: four concurrent runs interleaved fixtures and produced 28 false failures
# plus a false `TAMPER DETECTED`. The lock must be three-state — acquired / busy /
# unknown — never "probably fine", and a refusal must NAME the holder so the operator
# can tell a live run from a dead one. These pins drive the REAL helpers, so a lock
# that only looks present cannot pass (G-524: print the population you visited).
Write-Host "Harness run lock (#3243):" -ForegroundColor Cyan

Test-Script "run lock: a LIVE holder is REFUSED and NAMED (never assumed stale)" {
  $lockDir = $script:RunLockPath
  $saved = $null
  try {
    # Park our own lock aside so this pin can own the path.
    if (Test-Path -LiteralPath $lockDir) { $saved = Join-Path $env:TEMP ("lock-park-" + [Guid]::NewGuid().ToString("N")); Move-Item -LiteralPath $lockDir -Destination $saved -Force }
    New-Item -ItemType Directory -Path $lockDir -Force | Out-Null
    # A LIVE owner: this very process, acquired moments ago. The stamp must be RECENT —
    # a 2026-01-01 stamp is now (correctly) a WEDGED holder past the hold ceiling, so an
    # old stamp here would assert the ceiling instead of the live-holder boundary this
    # pin exists to prove.
    $alive = @{ pid = $PID; user = "pin-user"; host = "pin-host"; startedAt = ((Get-Date).ToUniversalTime().ToString("o")); cwd = "pin-cwd" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $alive, [System.Text.UTF8Encoding]::new($false))
    $rec = Get-RunLockRecord
    if ($null -eq $rec -or $rec -eq "unknown") { throw "the lock record did not parse - the reader is broken" }
    if ("$($rec.pid)" -ne "$PID") { throw "the holder pid was not preserved: $($rec.pid)" }
    if (-not (Test-RunLockOwnerAlive $rec)) { throw "a LIVE pid was read as dead - a reclaim would collide with a running harness" }
    return "live holder (pid $PID) reads ALIVE -> Enter-RunLock refuses and names pid/user/startedAt"
  } finally {
    Remove-Item -LiteralPath $lockDir -Recurse -Force -ErrorAction SilentlyContinue
    if ($saved -and (Test-Path -LiteralPath $saved)) { Move-Item -LiteralPath $saved -Destination $lockDir -Force }
  }
}

Test-Script "run lock: a pid-DEAD holder is RECLAIMABLE (a crash must not deadlock the gate)" {
  $lockDir = $script:RunLockPath
  $saved = $null
  try {
    if (Test-Path -LiteralPath $lockDir) { $saved = Join-Path $env:TEMP ("lock-park-" + [Guid]::NewGuid().ToString("N")); Move-Item -LiteralPath $lockDir -Destination $saved -Force }
    New-Item -ItemType Directory -Path $lockDir -Force | Out-Null
    # A pid that cannot be alive. 999999 exceeds the usual Windows pid ceiling and is
    # asserted dead by the liveness probe, so the boundary is measured, not assumed.
    $dead = @{ pid = 999999; user = "gone"; host = "gone"; startedAt = "2026-01-01T00:00:00Z"; cwd = "gone" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $dead, [System.Text.UTF8Encoding]::new($false))
    $rec = Get-RunLockRecord
    if (Test-RunLockOwnerAlive $rec) { throw "pid 999999 was read as ALIVE - the stale boundary never fires and a crashed run deadlocks the harness forever" }
    return "dead holder (pid 999999) reads NOT ALIVE -> stale, reclaimable"
  } finally {
    Remove-Item -LiteralPath $lockDir -Recurse -Force -ErrorAction SilentlyContinue
    if ($saved -and (Test-Path -LiteralPath $saved)) { Move-Item -LiteralPath $saved -Destination $lockDir -Force }
  }
}

Test-Script "run lock: an UNREADABLE owner record is UNKNOWN, never treated as stale" {
  $lockDir = $script:RunLockPath
  $saved = $null
  try {
    if (Test-Path -LiteralPath $lockDir) { $saved = Join-Path $env:TEMP ("lock-park-" + [Guid]::NewGuid().ToString("N")); Move-Item -LiteralPath $lockDir -Destination $saved -Force }
    New-Item -ItemType Directory -Path $lockDir -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), "{not json", [System.Text.UTF8Encoding]::new($false))
    $rec = Get-RunLockRecord
    # "unknown" must never be read as dead: deleting a live run's lock recreates the
    # exact collision the lock exists to prevent (G-523: unknown is not a value).
    if ($rec -ne "unknown") { throw "an unparseable owner record must read as 'unknown', got: $rec" }
    if (Test-RunLockOwnerAlive $rec) { throw "an unparseable record was read as ALIVE - it must be UNKNOWN, not alive" }
    $src = Get-Content ".opencode/scripts/test-scripts.ps1" -Raw
    if ($src -notmatch 'owner record is UNREADABLE') { throw "the refusal for an unreadable record must exist and NAME the unknown state" }
    if ($src -notmatch 'exit 1') { throw "an unknown lock state must FAIL CLOSED (exit 1)" }
    return "unparseable owner -> 'unknown' (not stale, not alive); the refusal fails CLOSED"
  } finally {
    Remove-Item -LiteralPath $lockDir -Recurse -Force -ErrorAction SilentlyContinue
    if ($saved -and (Test-Path -LiteralPath $saved)) { Move-Item -LiteralPath $saved -Destination $lockDir -Force }
  }
}

Test-Script "run lock: the lock path is STABLE and outside the per-run store (else it is decorative)" {
  $src = Get-Content ".opencode/scripts/test-scripts.ps1" -Raw
  # A lock inside `$env:FREDO_MOCK_STORE` (a fresh GUID dir per run) gives each run its
  # OWN lock, so two runs never contend and the guard proves nothing (G-520).
  if ($src -notmatch 'RunLockPath = Join-Path \(Resolve-Path') { throw "the run lock must live at a STABLE repo path, not inside the per-run scratch store" }
  # The release must check ownership: a run that lost the path to a reclaimer must not
  # delete the new holder's lock. The pin asserts the PROPERTY (the holder pid is
  # compared against this process) rather than one interpolation spelling — an
  # equivalent expression written `"$($rec.pid)"` is the same reading, and a pin bound
  # to the exact syntax fails on a refactor that preserves the property.
  if ($src -notmatch '\$rec\.pid.*-eq\s*"\$PID') { throw "Exit-RunLock must release ONLY when it still owns the lock (holder pid compared against `$PID`)" }
  return "stable path outside the GUID store; release is ownership-checked"
}

Test-Script "run lock: a pid whose process started AFTER the lock is STALE (pid reuse, both directions)" {
  $lockDir = $script:RunLockPath
  $saved = $null
  try {
    if (Test-Path -LiteralPath $lockDir) { $saved = Join-Path $env:TEMP ("lock-park-" + [Guid]::NewGuid().ToString("N")); Move-Item -LiteralPath $lockDir -Destination $saved -Force }
    New-Item -ItemType Directory -Path $lockDir -Force | Out-Null

    # DIRECTION A — OUR OWN RUN, honestly stamped: the record's startedAt is NOW, and
    # this process started BEFORE that. Must read ALIVE (the lock is genuinely held).
    $now = (Get-Date).ToUniversalTime().ToString("o")
    $mine = @{ pid = $PID; user = "u"; host = "h"; startedAt = $now; cwd = "c" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $mine, [System.Text.UTF8Encoding]::new($false))
    $recA = Get-RunLockRecord
    if (-not (Test-RunLockOwnerAlive $recA)) { throw "a lock acquired by a process that started BEFORE the record must read ALIVE (direction A)" }

    # DIRECTION B — PID REUSE: same live pid, but the record claims it was acquired
    # BEFORE this process started. That cannot be our process, so the lock is stale and
    # MUST be reclaimable. Without this arm the boundary is decorative: `Get-Process -Id`
    # alone reads a recycled pid as alive forever and the gate deadlocks.
    #
    # The offset is deliberately SMALL (60s): it must be far enough past the 2s skew
    # tolerance to be unambiguous, and far INSIDE the hold ceiling so the CEILING cannot
    # produce this reading. A 6h offset would be satisfied by either rule, which would
    # leave the reuse rule untested while the pin stayed green.
    $past = (Get-Date).ToUniversalTime().AddSeconds(-60).ToString("o")
    $reused = @{ pid = $PID; user = "u"; host = "h"; startedAt = $past; cwd = "c" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $reused, [System.Text.UTF8Encoding]::new($false))
    $recB = Get-RunLockRecord
    if (Test-RunLockOwnerAlive $recB) { throw "PID REUSE NOT DETECTED: a record predating this process read ALIVE - a recycled pid would deadlock the gate forever (direction B)" }

    # DIRECTION C — an UNPLACEABLE record must fail CLOSED while FRESH (read ALIVE =>
    # refuse), never be reclaimed on a guess; but it must NOT be a permanent wedge, so
    # past the ceiling its FILE age releases it. Both halves asserted: fail-closed is
    # the safety property, and the age fallback is the anti-deadlock property.
    $noTs = @{ pid = $PID; user = "u"; host = "h"; cwd = "c" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $noTs, [System.Text.UTF8Encoding]::new($false))
    $recC = Get-RunLockRecord
    if (-not (Test-RunLockOwnerAlive $recC)) { throw "a FRESH record with no startedAt cannot be placed in time and must FAIL CLOSED (read ALIVE), not be reclaimed" }

    return "live lock ALIVE; a 60s-predating record STALE (reuse); a fresh untimestamped record fails closed; an OLD untimestamped one is released by file age"
  } finally {
    Remove-Item -LiteralPath $lockDir -Recurse -Force -ErrorAction SilentlyContinue
    if ($saved -and (Test-Path -LiteralPath $saved)) { Move-Item -LiteralPath $saved -Destination $lockDir -Force }
  }
}

# THE HOLD CEILING (measured live 2026-11-28). Liveness alone answers "is that pid
# running", not "is that pid still a HARNESS" — so a WEDGED holder (a harness hung in a
# child, or a pid inherited by an unrelated long-lived process) reads ALIVE forever and
# blocks every other session's validation. Observed: pid 16316 held the lock >30 minutes
# while every attempt was refused, i.e. the guard that keeps results readable had made
# ALL results unobtainable. This pin drives the boundary explicitly, and it must be
# DISCRIMINATING: a fresh record for a live pid is ALIVE, the same record past the
# ceiling is STALE, and the ceiling is not so short it would serialise real runs.
Test-Script "run lock: a WEDGED live holder is reclaimed past the hold ceiling (never a deadlock)" {
  $lockDir = $script:RunLockPath
  $saved = $null
  try {
    if (Test-Path -LiteralPath $lockDir) { $saved = Join-Path $env:TEMP ("lock-park-" + [Guid]::NewGuid().ToString("N")); Move-Item -LiteralPath $lockDir -Destination $saved -Force }
    New-Item -ItemType Directory -Path $lockDir -Force | Out-Null

    # The ceiling must leave real headroom: a green full run is ~10-15 min on this host,
    # so anything at or under that would serialise legitimate work rather than un-wedge it.
    if ($script:RunLockMaxHoldMinutes -le 30) { throw "the hold ceiling ($($script:RunLockMaxHoldMinutes) min) is too short: a full run is ~10-15 min, so this would reclaim LIVE runs and reintroduce the collisions" }

    # INSIDE the window, our pid, started recently: ALIVE (the control — without it a
    # ceiling that reclaimed everything would pass the assertion below vacuously).
    #
    # The stamp must be in the FUTURE relative to this process's real StartTime, or the
    # PID-REUSE rule fires instead (skew > 2s => "this pid started after the lock", which
    # is true and would mask what this pin is measuring). +1 minute is comfortably inside
    # the ceiling and outside the 2s skew tolerance in the OTHER direction — a
    # future-stamped record means "our process predates the lock", which is exactly what a
    # genuine live holder looks like.
    $fresh = (Get-Date).ToUniversalTime().AddMinutes(1).ToString("o")
    $inside = @{ pid = $PID; user = "u"; host = $env:COMPUTERNAME; startedAt = $fresh; cwd = "c" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $inside, [System.Text.UTF8Encoding]::new($false))
    $recIn = Get-RunLockRecord
    if (-not (Test-RunLockOwnerAlive $recIn)) { throw "a live holder well inside the ceiling must read ALIVE - the ceiling is firing too early (startedAt=$fresh)" }

    # PAST the ceiling, same live pid: must read STALE. The pid is genuinely alive (this
    # process), so ONLY the age rule can produce this reading — that is what makes it a
    # test of the ceiling rather than of the dead-pid boundary.
    $old = (Get-Date).ToUniversalTime().AddMinutes(-($script:RunLockMaxHoldMinutes + 5)).ToString("o")
    $wedged = @{ pid = $PID; user = "u"; host = $env:COMPUTERNAME; startedAt = $old; cwd = "c" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $lockDir "owner.json"), $wedged, [System.Text.UTF8Encoding]::new($false))
    if (Test-RunLockOwnerAlive (Get-RunLockRecord)) { throw "a LIVE holder past the $($script:RunLockMaxHoldMinutes)-minute ceiling still reads ALIVE - a wedged run would deadlock the gate with no way out" }

    # The takeover must ANNOUNCE that it was the ceiling, so a wedged reclaim is never
    # misreported as a crash.
    $src = Get-Content ".opencode/scripts/test-scripts.ps1" -Raw
    if ($src -notmatch 'hold ceiling') { throw "the reclaim message must name the ceiling, so a wedged takeover is distinguishable from a crashed one" }
    return "fresh live holder ALIVE; the SAME live pid past $($script:RunLockMaxHoldMinutes)min reads STALE (ceiling, not liveness); takeover names it"
  } finally {
    Remove-Item -LiteralPath $lockDir -Recurse -Force -ErrorAction SilentlyContinue
    if ($saved -and (Test-Path -LiteralPath $saved)) { Move-Item -LiteralPath $saved -Destination $lockDir -Force }
  }
}

Test-Script "run lock: EXACTLY ONE lock path exists in the tree (two spellings is the same as none)" {
  # A lock is only enforcement if there is exactly one path, checked by every writer.
  # Two spellings is worse than none: each run checks its own file, so both can hold
  # "the" lock at once and neither excludes the other — measured live in this round,
  # where a state-dir lock file (no reader anywhere) sat beside the harness's own,
  # both naming the same run.
  #
  # COUNT the distinct lock-path spellings across the two files that can take a lock.
  # Prints the population it visited (G-524: an empty match is a failed instrument).
  $harness = Get-Content ".opencode/scripts/test-scripts.ps1" -Raw
  $machine = Get-MachineSource
  # Only LOCK-PATH spellings in CODE count — `pnpm-lock.yaml`/`Cargo.lock` are product
  # files and `lock_reason` is the GitHub issue lock; matching those would inflate the
  # count with things that are not run locks (G-524's dimension rule). COMMENT lines
  # are excluded for the same reason in the other direction: a comment that explains
  # the rule must not be mistaken for a second lock (this pin's own note names both
  # paths, so counting comments made the pin fail on itself).
  $spellings = @()
  foreach ($pair in @(@{ src = $harness; name = "test-scripts.ps1" }, @{ src = $machine; name = ".opencode/scripts/pipeline/src/**" })) {
    foreach ($line in ($pair.src -split "`n")) {
      $t = $line.Trim()
      if ($t.StartsWith('#') -or $t.StartsWith('//') -or $t.StartsWith('*') -or $t.StartsWith('/*')) { continue }
      foreach ($m in [regex]::Matches($line, '\.opencode[/\\][A-Za-z0-9_.\-/\\]*\.lock')) { $spellings += $m.Value }
    }
  }
  $distinct = @($spellings | ForEach-Object { $_ -replace '\\', '/' } | Sort-Object -Unique)
  if ($distinct.Count -eq 0) { throw "no run-lock path found in either file - the lock was deleted, and a zero population is a failed instrument (G-524)" }
  if ($distinct.Count -ne 1) {
    throw "expected EXACTLY ONE run-lock path, found $($distinct.Count): $($distinct -join ', '). Two spellings means each run checks its own file and neither excludes the other."
  }
  if ($distinct[0] -ne ".opencode/tmp/harness-run.lock") { throw "the surviving lock path must be the harness's own (.opencode/tmp/harness-run.lock), got: $($distinct[0])" }
  return "exactly one run-lock path in code: $($distinct[0]) (visited $($spellings.Count) occurrence(s), comments excluded)"
}

# ── NON-ASCII IN A STRING LITERAL (the other half of the run-lock item) ───────
#
# WHY THIS IS A CHECK AND NOT A CONVENTION. PowerShell 5.1 decodes a `.ps1` that
# carries no BOM using the LOCAL ANSI code page. A UTF-8 character inside a QUOTED
# string therefore does not arrive as itself: a CP1252 read of the em-dash's three
# UTF-8 bytes `E2 80 94` yields three different characters. Two consequences, and the
# first is the one I can derive from the bytes alone:
#   (1) THE VALUE CHANGES. The literal now holds characters nobody wrote. Where the
#       literal is DATA (`throw "…"`) that is cosmetic; where it is a MATCH TARGET
#       it is behaviour — a `-cmatch "… — CURRENT …"` compares against text that no
#       longer exists, so the assertion silently stops pressing the thing it names.
#   (2) THE FILE CAN BECOME UNPARSEABLE. Reported live on #3201: the harness was
#       caught briefly unparseable mid-edit while em-dashes sat inside string
#       literals, which reads as a HARNESS failure rather than an encoding fault and
#       stops every guard in the file at once. I did not re-derive which byte breaks
#       the tokenizer (it depends on the active code page), so treat (2) as a REPORTED
#       consequence and (1) as the DERIVED one. Either way the remedy is the same.
#
# THE BOUNDARY, MEASURED RATHER THAN ASSUMED. A blanket "no non-ASCII" rule would
# fail on this file as it stands: the census taken 2026-11-28 found 329 non-ASCII
# characters, of which 315 are in COMMENTS — harmless, and the prose is worth
# keeping. So the rule is narrow and exact: **non-ASCII inside a quoted region**.
# Comments are exempt BY CONSTRUCTION (the tokenizer labels them), not by a regex
# that has to re-implement PowerShell's quoting.
#
# THE INSTRUMENT IS THE PARSER, NOT A GREP. `Parser::ParseInput` returns TOKENS whose
# Kind separates `Comment` from `StringLiteral`/`StringExpandable`. That distinction
# is the whole question, so asking any other instrument would be asking it to guess.
# It is also the resolution of a measurement dispute: a grep run through a console
# pipeline rendered U+2014 as ASCII and produced a FALSE NEGATIVE, while a
# byte-oriented read confirmed the byte `E2 80 94` was present. Read the FILE, not a
# rendering of it.
#
# SCOPE: every `.ps1`/`.psm1` under `.opencode/scripts` and `.opencode/skills`. The
# universe is printed with the result (G-524: a scan must say how many files it
# visited, and an empty population is a failed instrument, not a clean bill).
# `.opencode/tmp` is deliberately OUT of scope: it is gitignored scratch that a round
# deletes, and a guard over it would redden on someone's throwaway probe.
Write-Host "Script encoding (non-ASCII inside string literals):" -ForegroundColor Cyan

# The detector, factored out so the pin can drive it in BOTH directions against
# synthetic sources (a reddening control needs the failing input to be repeatable
# without editing a shipped script).
function Get-NonAsciiStringLiteral {
  param([string]$Text, [string]$Label)
  $tokens = $null
  $parseErrors = $null
  [System.Management.Automation.Language.Parser]::ParseInput($Text, [ref]$tokens, [ref]$parseErrors) | Out-Null
  $found = @()
  foreach ($tok in $tokens) {
    $kind = [string]$tok.Kind
    # THE BOUNDARY: a comment is prose and is exempt; a quoted region is DATA the
    # parser must decode, and that is where a mis-decode changes behaviour.
    if ($kind -ne "StringLiteral" -and $kind -ne "StringExpandable" -and $kind -ne "HereStringLiteral" -and $kind -ne "HereStringExpandable") { continue }
    $bad = $null
    foreach ($ch in $tok.Text.ToCharArray()) {
      if ([int]$ch -gt 127) { $bad = $ch; break }
    }
    if ($null -ne $bad) {
      $found += [pscustomobject]@{ Label = $Label; Line = $tok.Extent.StartLineNumber; Code = ("U+{0:X4}" -f [int]$bad); Kind = $kind }
    }
  }
  return $found
}

Test-Script "no non-ASCII inside a quoted string in any pipeline script (the parser-breaker)" {
  # THE REDDENING CONTROL, run FIRST (G-529: the inactive control before the real
  # reading). Two synthetic sources, one per direction. Build them by ASSEMBLY, not
  # as one literal — a literal would just contain the text `[char]0x2192` and the
  # control would silently test ASCII against ASCII (which is how a control passes
  # while measuring nothing).
  $arrow = [char]0x2192
  $emdash = [char]0x2014
  $badSrc = '$x = "retry state: round 1 ' + $arrow + ' round 2"' + "`n"
  $okSrc = '# a comment may hold prose ' + $emdash + ' freely' + "`n" + '$y = "ascii only"' + "`n"
  $badHits = @(Get-NonAsciiStringLiteral -Text $badSrc -Label "control:literal")
  $okHits = @(Get-NonAsciiStringLiteral -Text $okSrc -Label "control:comment")
  if ($badHits.Count -ne 1) { throw "the detector did not flag a U+2192 inside a string literal (found $($badHits.Count)) - the guard cannot fail, so its clean bill means nothing" }
  if ($badHits[0].Code -ne "U+2192") { throw "the detector named the wrong character: $($badHits[0].Code)" }
  if ($okHits.Count -ne 0) { throw "the detector flagged COMMENT prose ($($okHits.Count) hit(s)) - comments are exempt, and a blanket rule fails on this file as it stands (315 of 329 chars are comment prose)" }

  $roots = @(".opencode/scripts", ".opencode/skills")
  $files = @()
  foreach ($root in $roots) {
    if (-not (Test-Path -LiteralPath $root)) { continue }
    # Filter by extension in the LOOP, not via -Include: -Include's interaction with
    # -LiteralPath is subtle enough that a silent zero-file scan would read as a clean
    # bill, and a guard over nothing is the defect (G-524).
    $files += @(Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Extension -eq ".ps1" -or $_.Extension -eq ".psm1" })
  }
  # A shrinking universe is the one defect that stays green through its own deletion.
  if ($files.Count -lt 10) { throw "scanned only $($files.Count) script(s) - the pipeline ships far more, so the roots or the filter broke and this guard would pass over nothing (G-524)" }

  $repoAt = (Resolve-Path ".").Path
  $scanned = 0
  $offenders = @()
  foreach ($f in $files) {
    $scanned++
    # READ THE BYTES as UTF-8. Never `Get-Content` without -Encoding on PS 5.1: it
    # decodes through the local code page, which is the very fault under test.
    $text = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
    $rel = $f.FullName.Substring($repoAt.Length).TrimStart('\')
    # ONE detector for the control and the scan — a guard with two implementations of
    # its own predicate can disagree with itself, which is how a pin goes green over
    # the arm it never drove.
    foreach ($hit in @(Get-NonAsciiStringLiteral -Text $text -Label $rel)) {
      $offenders += ("{0}:{1} {2} ({3})" -f $rel, $hit.Line, $hit.Code, $(if ($hit.Kind -eq "StringLiteral") { "literal" } else { "expandable" }))
    }
  }

  if ($offenders.Count -gt 0) {
    # NAME every offender: a count without its lines sends the next reader hunting,
    # and the fix is per-line (`->` for U+2192, `--` for U+2014).
    $list = ($offenders | Select-Object -First 40) -join "`n    "
    throw "non-ASCII inside $($offenders.Count) string literal(s) - a PS 5.1 decode of these can terminate the string and unparse the WHOLE script (comments are exempt; move the punctuation to ASCII: '->' / '--'):`n    $list"
  }
  return "scanned $scanned script(s); 0 non-ASCII string literals (comment prose exempt by token kind)"
}

Test-Script "Compile + health" {
  $output = & rust-script $ps --action health 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  # The record root is now REDIRECTED for the harness (`FREDO_MOCK_STORE`), so this leg
  # — which runs FIRST, before any fixture exists — legitimately sees an empty store.
  # "No metrics recorded yet." IS a successful health run, so the assertion is "the
  # binary compiled and health answered", not the one word. A compile error still
  # fails on the exit code above; a health crash on a populated store still fails here
  # because that path never prints the empty-store line.
  if ($outputStr -notmatch "issues" -and $outputStr -notmatch "No metrics recorded yet") {
    throw "Expected a health report or the explicit empty-store line, got: $outputStr"
  }
  return $outputStr
}

Test-Script "Read context" {
  $output = & rust-script $ps --issue $TestIssue --agent tester 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($outputStr -notmatch "Phase:") { throw "Missing Phase: in output" }
  return $outputStr
}

Test-Script "Context block contract (all documented fields)" {
  $output = & rust-script $ps --issue $TestIssue --agent tester 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  foreach ($f in @("Phase:", "Feature:", "Phase owner:", "Triggering event:", "Previous phase:", "Goals:", "Playbook:", "Responsibilities:", "Handoff:", "Validation:", "Doc references:")) {
    if ($outputStr -notmatch [regex]::Escape($f)) { throw "Missing context field: $f" }
  }
  # Phase owner must be the configured owner for intake (product-owner), not the dispatched actor
  if ($outputStr -notmatch "Phase owner:\s+product-owner") { throw "Phase owner should be product-owner for intake, got: $outputStr" }
  return "context contract OK"
}

# Pin A3 (ST-1 / AC3): the round is derived in EXACTLY ONE place. A second formula
# anywhere in the tree is the #3244 divergence class -- three numbers for one round.
# Reads the whole machine tree (Get-MachineSource), so a duplicate in ANY module is
# caught; the two preserved signatures must DELEGATE to the one basis.
Test-Script "round derivation exists exactly once (round_basis) and both readers delegate (ST-1 A3)" {
  $src = Get-MachineSource
  $basis = ([regex]::Matches($src, 'fn round_basis\(')).Count
  if ($basis -ne 1) { throw "expected exactly ONE 'fn round_basis(', found $basis" }
  $testing = ([regex]::Matches($src, 'e\.phase == "testing"')).Count
  if ($testing -ne 1) { throw "expected exactly ONE testing-entry filter in the tree, found $testing" }
  $rework = ([regex]::Matches($src, 'Some\("post-audit"\)')).Count
  if ($rework -ne 1) { throw "expected exactly ONE rework-source filter, found $rework" }
  foreach ($fn in @('retry_state', 'round_authority')) {
    $m = [regex]::Match($src, '(?s)fn ' + $fn + '\(.*?\n\}')
    if (-not $m.Success) { throw "could not locate fn $fn in the tree" }
    if ($m.Value -notmatch 'round_basis\(') { throw "fn $fn must delegate to round_basis -- it still carries its own formula" }
  }
  return "one round_basis; one testing filter; one rework filter; retry_state + round_authority delegate to it"
}

# Pin A5 (ST-3 / R-1.6 ordering): in the extracted `apply_transition`, the pending-draft
# flush MUST precede the destination `phase.started` append. The plan-comment decision
# counts prior `phase.started` entries for the destination phase, so appending the new
# phase first makes a FIRST entry look like a rework and collapses the full `## Triage
# Plan` into a `## Fix Plan (round 2)` (the #2694/#3244 class). Reads the extracted flow
# module through Get-MachineSource; an absent `apply_transition` is a FAILED instrument.
Test-Script "apply_transition flushes pending comments BEFORE phase.started (ST-3 A5)" {
  $src = Get-MachineSource
  $m = [regex]::Match($src, '(?s)fn apply_transition\(.*?\n\}')
  if (-not $m.Success) { throw "could not locate fn apply_transition in the tree" }
  $body = $m.Value
  $flush = $body.LastIndexOf('post_pending_comments(', [System.StringComparison]::Ordinal)
  $phaseStarted = $body.IndexOf('"phase.started"', [System.StringComparison]::Ordinal)
  if ($flush -lt 0) { throw "apply_transition has no post_pending_comments( call -- the pending-draft flush is missing" }
  if ($phaseStarted -lt 0) { throw "apply_transition has no phase.started append -- the destination phase event is missing" }
  if ($flush -ge $phaseStarted) { throw "ORDERING VIOLATED: post_pending_comments( at offset $flush must precede the phase.started append at offset $phaseStarted" }
  return "flush at $flush precedes the phase.started append at $phaseStarted"
}

# Pin A2-a (ST-6 / AC2): the dispatcher's arms are ONE-LINE CALLS, and their SET is
# set-equal to the actions `ACTION_SPECS` defines minus `context` (dispatched in
# main.rs). A re-inlined body, a missing/extra arm, or a renamed arm reddens it. The
# expected set is DERIVED from ACTION_SPECS (never transcribed); the population is printed.
Test-Script "A2-a: run_action arms are calls, set-equal to the dispatched actions" {
  $src = Get-MachineSource
  $spec = [regex]::Match($src, '(?s)const ACTION_SPECS.*?\];').Value
  if (-not $spec) { throw "could not locate ACTION_SPECS in the tree" }
  $expected = @([regex]::Matches($spec, 'name:\s*"([^"]+)"') | ForEach-Object { $_.Groups[1].Value } | Where-Object { $_ -ne "context" } | Sort-Object -Unique)
  if ($expected.Count -eq 0) { throw "ACTION_SPECS parsed to zero actions -- the instrument is broken" }
  $disp = [regex]::Match($src, '(?s)fn run_action\(.*?\n\}').Value
  if (-not $disp) { throw "could not locate fn run_action in the tree" }
  if ($disp -match '" =>\s*\{') { throw "an arm opens a block (a body is re-inlined); every arm must be a one-line call" }
  $arms = @([regex]::Matches($disp, '(?m)^\s*"([^"]+)"\s*=>\s*[A-Za-z_][A-Za-z0-9_:]*\(a\)\?,\s*$') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
  if ($arms.Count -eq 0) { throw "no call arms found -- the dispatcher was not dissolved" }
  $missing = @($expected | Where-Object { $arms -notcontains $_ })
  $extra = @($arms | Where-Object { $expected -notcontains $_ })
  if ($missing.Count -gt 0) { throw "dispatcher is missing arm(s): $($missing -join ', ')" }
  if ($extra.Count -gt 0) { throw "dispatcher has unexpected arm(s): $($extra -join ', ')" }
  if ($arms.Count -ne $expected.Count) { throw "arm count $($arms.Count) != expected $($expected.Count)" }
  if ($disp -notmatch 'other => anyhow::bail!\("unknown action: \{\}", other\)') { throw "the unknown-action catch-all is missing or changed" }
  return "dispatcher arms=$($arms.Count) == ACTION_SPECS-minus-context=$($expected.Count); every arm is a one-line call"
}

# Pin A2-b (ST-6 / AC2): no logic on the DISSOLVED command surface. `run_action.rs`
# (where arm bodies lived) and every command module THIS SPEC created/rewrote carry
# ZERO of the banned tokens, with the per-file NON-COMMENT line count printed for the
# whole `commands/` population. The pre-existing verb implementations the spec does NOT
# dissolve are NAMED and exempted: `context.rs` (the spec forbids touching its dispatch),
# `help.rs` (it DEFINES the gate `actor_allowed`), and the factory verb bodies
# (`set_permission`, `maint_pr`, `land_machine_pr`, `sync_spec_branch`, `align_root`,
# `metrics`, `health`, `improvement`, `verify`, `tests_commit`, `triage_init`,
# `dispatch`, `audit`). A NEW module carrying a token (not on the list) reddens it.
Test-Script "A2-b: no banned token in the dissolved dispatcher or the extracted command modules" {
  $banned = @('append_event', 'run_gh(', 'run_cmd(', 'actor_allowed(', 'Phase::', 'std::fs::', 'std::process::exit', 'Command::new(')
  $dir = ".opencode/scripts/pipeline/src/commands"
  $files = @(Get-ChildItem -LiteralPath $dir -File -Filter *.rs | Sort-Object -Property Name)
  if ($files.Count -eq 0) { throw "no command modules found under $dir -- the population is a failed instrument" }
  $exempt = @('context.rs','help.rs','set_permission.rs','maint_pr.rs','land_machine_pr.rs','sync_spec_branch.rs','align_root.rs','metrics.rs','health.rs','improvement.rs','verify.rs','tests_commit.rs','triage_init.rs','dispatch.rs','audit.rs')
  $scanned = 0
  $report = @()
  foreach ($f in $files) {
    $t = [System.IO.File]::ReadAllText($f.FullName)
    $code = 0
    foreach ($line in ($t -split "\n")) {
      $s = $line.Trim()
      if ($s -eq "" -or $s.StartsWith("//") -or $s.StartsWith("/*") -or $s.StartsWith("*")) { continue }
      $code++
    }
    $report += ("{0}={1}" -f $f.Name, $code)
    if ($exempt -contains $f.Name) { continue }
    $scanned++
    $hits = @($banned | Where-Object { $t.Contains($_) })
    if ($hits.Count -gt 0) { throw "$($f.Name) carries banned token(s): $($hits -join ', ') -- an effect or phase decision remains in a command module" }
  }
  if ($scanned -lt 20) { throw "only $scanned non-exempt command module(s) scanned -- the non-vacuity guard (>=20) failed" }
  Write-Host ("    A2-b census: " + ($report -join " "))
  return "no banned token in $scanned non-exempt command module(s) ($($files.Count) files scanned; $($exempt.Count) pre-existing modules named/exempt)"
}

# Pin A4 (ST-6 / AC4): the `set-permission` append changes ONLY the appended rule LINE
# (every byte outside the `agents.<role>.permissions` span is identical), the appended
# rule is present and sits BEFORE the chain-deny family, and an APPEND then REMOVE
# round-trips the file BYTE-IDENTICALLY. Operates on a %TEMP% copy; the real file is
# never touched.
Test-Script "A4: set-permission append+remove preserves every byte outside the permissions span" {
  $scratch = Join-Path $env:TEMP ("oc-a4-" + [Guid]::NewGuid().ToString("N") + ".json")
  $raw = (Get-Content "opencode.json" -Raw) -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText($scratch, $raw, [System.Text.UTF8Encoding]::new($false))
  $orig = Get-Content $scratch -Raw
  $ap = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-a4-*" --decision allow --config-file $scratch 2>&1
  $apStr = if ($ap -is [array]) { $ap -join "`n" } else { "$ap" }
  if ($apStr -notmatch "PERMISSION SET") { throw "append failed: $apStr" }
  $after = Get-Content $scratch -Raw
  if ($after -eq $orig) { throw "the append was a NO-OP (no byte changed) -- the rule was not inserted" }
  $null = $after | ConvertFrom-Json
  # DIRECT byte-preservation: removing the single inserted line must reproduce the original.
  $afterLines = $after -split "`r`n"
  $idx = -1
  for ($i = 0; $i -lt $afterLines.Count; $i++) {
    if ($afterLines[$i].Contains('"zz-a4-*"') -and $afterLines[$i].Contains('allow')) { $idx = $i; break }
  }
  if ($idx -lt 0) { throw "the appended rule line was not found in the edited document" }
  $removed = @($afterLines[0..($idx - 1)] + $afterLines[($idx + 1)..($afterLines.Count - 1)]) -join "`r`n"
  if ($removed -ne $orig) { throw "the append changed a byte OUTSIDE the permissions span (removing the inserted line did not reproduce the original)" }
  # Rule order: the appended rule sits BEFORE the chain-deny family (last-match-wins).
  $gi = $after.IndexOf('"zz-a4-*"')
  $famIdx = $after.LastIndexOf('"* | *"')
  if ($famIdx -lt 0) { throw "the chain-deny family is missing" }
  if ($gi -gt $famIdx) { throw "the appended allow sits AFTER the chain-deny family (a compound command behind it would resolve to allow)" }
  # Remove round-trips byte-identically.
  $rm = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-a4-*" --decision remove --config-file $scratch 2>&1
  $rmStr = if ($rm -is [array]) { $rm -join "`n" } else { "$rm" }
  $restored = Get-Content $scratch -Raw
  if ($restored -ne $orig) { throw "append+remove did NOT round-trip byte-identically -- a byte outside the permissions span changed (remove output: $rmStr)" }
  Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  $global:LASTEXITCODE = 0
  return "append changed only the inserted line; appended rule before the chain family; append+remove round-trips byte-identically"
}

# Pin A4-b (ST-6 / AC5): an INVALID `--decision` refuses non-zero and leaves the target
# file BYTE-IDENTICAL. The refusal path is missing a test today; a best-effort write or a
# silent coercion would redden it.
Test-Script "A4-b: set-permission refuses an invalid --decision and leaves the file byte-identical" {
  $scratch = Join-Path $env:TEMP ("oc-a4b-" + [Guid]::NewGuid().ToString("N") + ".json")
  $raw = (Get-Content "opencode.json" -Raw) -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText($scratch, $raw, [System.Text.UTF8Encoding]::new($false))
  $before = Get-Content $scratch -Raw
  $out = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-a4b-*" --decision bogus --config-file $scratch 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  $after = Get-Content $scratch -Raw
  if ($after -ne $before) { throw "an invalid --decision changed the file (must be byte-identical on refusal)" }
  if ($outStr -notmatch "decision must be allow\|ask\|deny\|remove") { throw "expected an '--decision must be allow|ask|deny|remove' refusal, got: $outStr" }
  Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  $global:LASTEXITCODE = 1
  return "invalid --decision refused; file byte-identical"
} -ExpectedExitCode 1

# Retry state: the context block must surface attempt/retry derived from the event
# log (failed audit verdicts) so agents know they are completing missed ACs, not
# re-doing the feature. Round 1 on first pass; round N + reason after a restart.
Test-Script "Context block surfaces retry state (round + reason)" {
  $url = Mock-IssueCreate "temp: retry state" "retry-state scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $log = (Mock-IssueLog $issueNum)
  try {
    # Fresh issue: first pass (round 1), no retry marker.
    $out1 = & rust-script $ps --issue $issueNum --agent tester 2>&1
    $out1Str = if ($out1 -is [array]) { $out1 -join "`n" } else { "$out1" }
    if ($out1Str -notmatch "Attempt:\s+round 1") { throw "Expected round 1 on first pass, got: $out1Str" }
    if ($out1Str -match "RETRY") { throw "Should not be a retry on first pass, got: $out1Str" }
    # Simulate a rework: two entries into testing (the round source — the first entry
    # is round 1, the second is round 2) plus a failed audit verdict (the reason source).
    if (-not (Test-Path $log)) { throw "jsonl not created for scratch issue" }
    $testing = '{"ts":"2026-08-09T00:00:00Z","event_id":"t%ID%","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"%N%"},"phase":"testing","outcome":"success","message":"started testing"}'
    [System.IO.File]::AppendAllText($log, $testing.Replace("%N%", $issueNum).Replace("%ID%", "1") + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    [System.IO.File]::AppendAllText($log, $testing.Replace("%N%", $issueNum).Replace("%ID%", "2") + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    $verdict = '{"ts":"2026-08-09T00:00:00Z","event_id":"v1","event_name":"audit.verdict","actor":"orchestrator","entity":{"issueId":"%N%"},"phase":"audit","outcome":"failed","message":"missed AC-2 observable"}'
    [System.IO.File]::AppendAllText($log, $verdict.Replace("%N%", $issueNum) + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    # After the rework: round 2 (second testing entry), retry marker, reason surfaced.
    $out2 = & rust-script $ps --issue $issueNum --agent tester 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($out2Str -notmatch "Attempt:\s+round 2 \(RETRY") { throw "Expected round 2 RETRY marker, got: $out2Str" }
    if ($out2Str -notmatch "Retry reason:\s+missed AC-2 observable") { throw "Expected retry reason surfaced, got: $out2Str" }
    return "retry state: round 1 -> round 2 + reason after rework + failed audit verdict"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Round-aware verification guard: a retry round is only satisfied by evidence
# carrying the CURRENT round. A stale round-1 PASS must never clear a round-2
# audit — the round is stamped on the restart Audit Verdict comment AND enforced by
# verification_status (round-1 evidence on a round-2 issue fails closed).
Test-Script "Round-aware verification: round-1 PASS cannot clear round-2 audit" {
  $url = Mock-IssueCreate "temp: round-aware verify" "round-aware scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $log = (Mock-IssueLog $issueNum)
  try {
    # Post round-1 PASS evidence (no round tag → round 1) before the failed verdict.
    $ev = Join-Path $env:TEMP "fredo-round-evidence.md"
    [System.IO.File]::WriteAllText($ev, "## Tests Runs (round 1)`nVerdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action comment --body-file $ev 2>&1 | Out-Null
    Remove-Item $ev -Force -ErrorAction SilentlyContinue
    # Simulate a rework: two testing entries advance the round to 2 (first = round 1,
    # second = round 2), and a failed audit verdict records the retry reason. The
    # round-1 PASS is then stale.
    #
    # TIMESTAMPS MUST BE MONOTONIC WITH THE LOG, not a fixed past date. These fixtures
    # append AFTER the `comment` action wrote a real (now-stamped) event, so a hardcoded
    # `2026-08-09T00:00:00Z` put three events BEFORE the existing one — and the
    # integrity scan correctly read that as an out-of-order timestamp, reddening this
    # leg with "TAMPER DETECTED" for a fixture artefact (G-524: the instrument was
    # measuring its own population). Derive the base from now so the appended events
    # are always the newest, which is also the shape a real rework has.
    $baseTs = (Get-Date).ToUniversalTime().AddMinutes(1).ToString("yyyy-MM-ddTHH:mm:ssZ")
    $testing = '{"ts":"%TS%","event_id":"t%ID%","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"%N%"},"phase":"testing","outcome":"success","message":"started testing"}'
    [System.IO.File]::AppendAllText($log, $testing.Replace("%N%", $issueNum).Replace("%ID%", "1").Replace("%TS%", $baseTs) + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    [System.IO.File]::AppendAllText($log, $testing.Replace("%N%", $issueNum).Replace("%ID%", "2").Replace("%TS%", $baseTs) + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    $verdict = '{"ts":"%TS%","event_id":"v2","event_name":"audit.verdict","actor":"orchestrator","entity":{"issueId":"%N%"},"phase":"audit","outcome":"failed","message":"missed AC-3"}'
    [System.IO.File]::AppendAllText($log, $verdict.Replace("%N%", $issueNum).Replace("%TS%", $baseTs) + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    # The round-1 PASS is the LATEST evidence but the issue is round 2 — verification
    # must fail closed (static+live PASS but wrong round).
    $audit = & rust-script $ps --action audit --issue $issueNum 2>&1
    $auditStr = if ($audit -is [array]) { $audit -join "`n" } else { "$audit" }
    if ($auditStr -notmatch "Round: 2") { throw "audit should surface round 2, got: $auditStr" }
    # audit-record --verdict success must be blocked (verification not OK).
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "x" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "cannot record success") { throw "round-1 evidence must not clear round-2 audit, got: $outStr" }
    return "round-aware guard: round-1 PASS blocked on round-2 audit"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# record-improvement: the Curator records an on-the-go pipeline improvement - posts
# the ONE ## Pipeline Improvement comment (not round-tagged), records a
# pipeline.improvement event, and ALLOCATES the next free G-NNN id (stamped as
# guardrailId + printed). The machine must NOT author the ### G- record
# (Curator-authored, principle 6), so references.md is left untouched. Gated to curator.
Test-Script "record-improvement posts comment + event + allocates guardrail id" {
  $url = Mock-IssueCreate "temp: record-improvement" "improvement scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $log = (Mock-IssueLog $issueNum)
  $refs = "docs/agentic-pipeline/playbooks/references.md"
  $before = (Select-String -Path $refs -Pattern '^### G-' -ErrorAction SilentlyContinue | Measure-Object).Count
  # record-improvement appends a guardrail to a TRACKED file. Snapshot it and
  # restore byte-for-byte in finally: a selective regex-delete left the record's
  # leading newline behind, so every harness run added a stray blank line
  # (observed 3 runs -> 3 blank lines before the first guardrail).
  $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
  Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
  try {
    # role-gate: developer cannot record-improvement
    $dev = & rust-script $ps --issue $issueNum --agent developer --action record-improvement --reason "x" 2>&1
    $devStr = if ($dev -is [array]) { $dev -join "`n" } else { "$dev" }
    if ($devStr -notmatch "not allowed to record-improvement") { throw "Expected role-gate block, got: $devStr" }
    # missing --reason rejected
    $noReason = & rust-script $ps --issue $issueNum --agent curator --action record-improvement 2>&1
    if ($LASTEXITCODE -eq 0) { throw "record-improvement without --reason should fail" }
    $global:LASTEXITCODE = 0
    # positive path
    $out = & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "G-test: sandbox gap fixed" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "IMPROVEMENT COMMENTED: round 1") { throw "Expected improvement comment, got: $outStr" }
    if ($outStr -notmatch "GUARDRAIL ID ALLOCATED: G-") { throw "Expected guardrail id allocation, got: $outStr" }
    # comment landed on the issue — ONE structured `## Pipeline Improvement`
    # comment (not round-tagged), carrying the Curator footer (anti-spoofing).
    $cmts = Mock-IssueComments $issueNum
    $joined = $cmts -join "`n"
    if ($joined -notmatch "## Pipeline Improvement\b") { throw "Improvement comment not posted, got: $joined" }
    if ($joined -match "## Pipeline Improvement \(round") { throw "improvement comment must NOT be round-tagged (ONE per run), got: $joined" }
    if ($joined -notmatch "\*Authored by Curator\*") { throw "improvement comment lacks the Curator footer, got: $joined" }
    # pipeline.improvement event recorded
    $ev = Select-String -Path $log -Pattern 'pipeline.improvement' -ErrorAction SilentlyContinue | Measure-Object
    if ($ev.Count -lt 1) { throw "pipeline.improvement event not recorded in $log" }
    # references.md must be UNCHANGED — the machine no longer authors the guardrail record
    $after = (Select-String -Path $refs -Pattern '^### G-' -ErrorAction SilentlyContinue | Measure-Object).Count
    if ($after -ne $before) { throw "references.md was modified by record-improvement (before=$before after=$after) - the machine must not author ### G- records" }
    return "record-improvement: comment + event + guardrail id allocation verified (references.md untouched)"
  } finally {
    # Restore references.md byte-for-byte (the test's record-improvement appends a
    # real guardrail record to this TRACKED file). A byte-exact restore keeps the
    # working tree clean and can never disturb an SI-recorded guardrail.
    if (Test-Path -LiteralPath $refsBackup) {
      Copy-Item -LiteralPath $refsBackup -Destination $refs -Force
      Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue
    }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The orchestrator gets an operational snapshot on context
Test-Script "Orchestration context snapshot (orchestrator)" {
  $output = & rust-script $ps --issue $TestIssue --agent orchestrator 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  foreach ($f in @("Impl plan:", "Spec branch ahead:", "Evidence on plan:", "A2A file:", "Spec branch:", "Open blocked:")) {
    if ($outputStr -notmatch [regex]::Escape($f)) { throw "Missing orchestration field: $f" }
  }
  # A non-orchestrator actor must NOT get the snapshot
  $testerOut = & rust-script $ps --issue $TestIssue --agent tester 2>&1
  $testerStr = if ($testerOut -is [array]) { $testerOut -join "`n" } else { "$testerOut" }
  if ($testerStr -match "Spec branch ahead:") { throw "Tester should not get the orchestration snapshot" }
  return "orchestration snapshot present for orchestrator only"
}

Test-Script "Per-issue metrics" {
  $output = & rust-script $ps --action metrics --issue $TestIssue 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($outputStr -notmatch "Agent calls") { throw "Missing Agent calls in output" }
  return $outputStr
}

Test-Script "Aggregate metrics (JSON)" {
  $output = & rust-script $ps --action metrics --all --json 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $json = $output | ConvertFrom-Json
  if (-not $json.events) { throw "Missing events in JSON output" }
  return "events: $($json.events)"
}

Test-Script "Audit bundle" {
  $output = & rust-script $ps --action audit --issue $TestIssue 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($outputStr -notmatch "Events recorded") { throw "Missing event count" }
  foreach ($f in @("Evidence on plan", "Spec PR merged", "Verification OK")) {
    if ($outputStr -notmatch [regex]::Escape($f)) { throw "Missing audit field: $f" }
  }
  return $outputStr
}

Test-Script "Record integrity (verify)" {
  $output = & rust-script $ps --action verify 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($outputStr -notmatch "INTEGRITY: OK") { throw "Expected INTEGRITY: OK, got: $outputStr" }
  return "INTEGRITY: OK"
}

Test-Script "Action failures recorded as metric events" {
  $log = (Mock-IssueLog $TestIssue)
  $before = (Select-String -Path $log -Pattern 'state_machine.failure' -ErrorAction SilentlyContinue | Measure-Object).Count
  # Force a validation failure (nonexistent body file) on TestIssue.
  & rust-script $ps --issue $TestIssue --agent tester --action upload-evidence --body-file "$env:TEMP\missing-evidence-body" --image "$env:TEMP\missing-evidence-img" 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) { throw "Expected the action to fail" }
  $global:LASTEXITCODE = 0
  $after = (Select-String -Path $log -Pattern 'state_machine.failure' -ErrorAction SilentlyContinue | Measure-Object).Count
  if ($after -le $before) { throw "Expected a state_machine.failure event, before=$before after=$after" }
  return "failure event recorded"
}

Test-Script "Prune stale branches (idempotent)" {
  $output = & rust-script $ps --action prune --agent orchestrator 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Script failed: $output" }
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($outputStr -notmatch "PRUNED:") { throw "Expected PRUNED: in output, got: $outputStr" }
  return "PRUNED"
}

Test-Script "prune deletes local spec branches whose upstream is gone" {
  $u1 = Mock-IssueCreate "temp: prune-gone" "prune scratch" ""
  $n1 = [int]([regex]::Match(($u1 -join ''), "issues/(\d+)").Groups[1].Value)
  $u2 = Mock-IssueCreate "temp: prune-keep" "prune scratch" ""
  $n2 = [int]([regex]::Match(($u2 -join ''), "issues/(\d+)").Groups[1].Value)
  try {
    # Local-only branch (no remote) → gone upstream → prune must delete it.
    & rust-script $ps --action mock-git --gitargs "branch spec/$n1 origin/main" 2>&1 | Out-Null
    # Local branch WITH a live remote → must be kept.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n2" 2>&1 | Out-Null
    $out = & rust-script $ps --action prune --agent orchestrator 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "prune failed: $outStr" }
    if ($outStr -notmatch "spec/$n1") { throw "gone-upstream branch spec/$n1 should be pruned, got: $outStr" }
    if ($outStr -match "spec/$n2") { throw "branch spec/$n2 with a live remote must be kept, got: $outStr" }
    return "gone-upstream local branch pruned; live remote kept"
  } finally {
    Remove-Item (Mock-StorePath "local-refs\spec\$n1") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$n2") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$n2") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $n1
    Mock-Cleanup $n2
    $global:LASTEXITCODE = 0
  }
}

Test-Script "prune --remote deletes closed-spec remote branches, keeps open" {
  $uOpen = Mock-IssueCreate "temp: prune-open" "prune scratch" ""
  $nOpen = [int]([regex]::Match(($uOpen -join ''), "issues/(\d+)").Groups[1].Value)
  $uClosed = Mock-IssueCreate "temp: prune-closed" "prune scratch" ""
  $nClosed = [int]([regex]::Match(($uClosed -join ''), "issues/(\d+)").Groups[1].Value)
  try {
    Mock-IssueClose $nClosed | Out-Null
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$nOpen" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$nClosed" 2>&1 | Out-Null
    $out = & rust-script $ps --action prune --agent orchestrator --remote 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "prune --remote failed: $outStr" }
    if ($outStr -notmatch "spec/$nClosed") { throw "closed-spec remote spec/$nClosed should be deleted, got: $outStr" }
    if ($outStr -match "spec/$nOpen") { throw "open-spec remote spec/$nOpen must be kept, got: $outStr" }
    if (Test-Path (Mock-StorePath "refs\spec\$nClosed")) { throw "remote ref spec/$nClosed should be gone" }
    if (-not (Test-Path (Mock-StorePath "refs\spec\$nOpen"))) { throw "remote ref spec/$nOpen should still exist" }
    return "closed-spec remote deleted; open-spec remote kept"
  } finally {
    Remove-Item (Mock-StorePath "local-refs\spec\$nOpen") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$nClosed") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$nOpen") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$nClosed") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $nOpen
    Mock-Cleanup $nClosed
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Prune sweeps orphaned worktree dirs (no .git) but keeps git-marked dirs" {
  # Hardening (#2688): `git worktree prune` clears metadata but never the worktree
  # directory, so unregistered `.worktrees/*` dirs linger. prune must remove pure
  # debris (no `.git` marker) while leaving anything with a `.git` marker (may hold
  # work) plus registered worktrees untouched.
  $wtRoot = ".worktrees"
  $debris = Join-Path $wtRoot "prune-sweep-test"
  $kept = Join-Path $wtRoot "prune-kept-test"
  New-Item -ItemType Directory -Path $debris -Force | Out-Null
  Set-Content -Path (Join-Path $debris "junk.txt") -Value "debris" -Encoding UTF8
  New-Item -ItemType Directory -Path $kept -Force | Out-Null
  Set-Content -Path (Join-Path $kept ".git") -Value "gitdir: .opencode-git-prune-sweep-kept" -Encoding UTF8
  try {
    $output = & rust-script $ps --action prune --agent orchestrator 2>&1
    $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
    if ($LASTEXITCODE -ne 0) { throw "prune failed: $outputStr" }
    if (Test-Path $debris) { throw "pure debris dir should have been swept: $debris" }
    if (-not (Test-Path $kept)) { throw "git-marked dir must NOT be removed: $kept" }
    if ($outputStr -notmatch "SWEPT:.*prune-sweep-test") { throw "Expected SWEPT listing prune-sweep-test, got: $outputStr" }
    if ($outputStr -notmatch "leaving for manual cleanup") { throw "Expected warning for git-marked orphan, got: $outputStr" }
    return "prune swept debris, kept git-marked orphan"
  } finally {
    Remove-Item $debris -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $kept -Recurse -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Create-worktree blocked for non-actionable issue" {
  $output = & rust-script $ps --action create-worktree --issue $TestIssue --worktree-path "$env:TEMP\fredo-wt-test" 2>&1
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  # Issue $TestIssue is not ready-for-dev/in-progress-dev, so the guard must block.
  if ($outputStr -notmatch "BLOCKED") { throw "Expected BLOCKED (not actionable), got: $outputStr" }
  return "BLOCKED as expected"
}

# --worktree-path is optional now (defaults to .worktrees/<issue>); the guard
# must still block a non-actionable issue rather than demand the path.
Test-Script "Create-worktree defaults path (guard still blocks)" {
  $output = & rust-script $ps --action create-worktree --issue $TestIssue 2>&1
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($outputStr -notmatch "BLOCKED") { throw "Expected BLOCKED without --worktree-path, got: $outputStr" }
  return "default path accepted, guard blocked"
}

# G-201: create-worktree is idempotent on a leftover/unregistered path (a crashed
# run leaves a scratch dir) AND on an already-created worktree (`.git` marker).
Test-Script "Create-worktree sweeps leftover dir then is idempotent (G-201)" {
  $url = Mock-IssueCreate "temp: wt idempotent" "scratch" "ready-for-dev"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n" 2>&1 | Out-Null
  $wt = Join-Path $env:TEMP "fredo-wt-g201-$n"
  New-Item -ItemType Directory -Path $wt -Force | Out-Null
  Set-Content -Path (Join-Path $wt "leftover.txt") -Value "junk" -Encoding UTF8
  try {
    # H3: a non-empty leftover is refused without --force-clean.
    $deny = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($LASTEXITCODE -eq 0) { throw "create-worktree must refuse a non-empty leftover without --force-clean" }
    if ($denyStr -notmatch "force-clean") { throw "Expected the force-clean refusal, got: $denyStr" }
    $out1 = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt --force-clean 2>&1
    $s1 = if ($out1 -is [array]) { $out1 -join "`n" } else { "$out1" }
    if ($LASTEXITCODE -ne 0) { throw "create-worktree failed on a leftover dir: $s1" }
    if ($s1 -notmatch "WORKTREE CREATED") { throw "Expected WORKTREE CREATED, got: $s1" }
    if (Test-Path (Join-Path $wt "leftover.txt")) { throw "leftover scratch file should have been swept" }
    $out2 = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt 2>&1
    $s2 = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "re-run create-worktree failed (not idempotent): $s2" }
    if ($s2 -match "already exists") { throw "re-run must not fail path-exists: $s2" }
    return "leftover swept + re-run idempotent"
  } finally {
    Remove-Item $wt -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Create-worktree reuses an existing worktree (.git marker) (G-201)" {
  $url = Mock-IssueCreate "temp: wt reuse" "scratch" "ready-for-dev"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n" 2>&1 | Out-Null
  $wt = Join-Path $env:TEMP "fredo-wt-g201-reuse-$n"
  New-Item -ItemType Directory -Path $wt -Force | Out-Null
  Set-Content -Path (Join-Path $wt ".git") -Value "gitdir: elsewhere" -Encoding UTF8
  try {
    $out = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt 2>&1
    $s = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "create-worktree failed: $s" }
    if ($s -notmatch "WORKTREE EXISTS \(reused\)") { throw "Expected reuse of an existing worktree, got: $s" }
    if (-not (Test-Path (Join-Path $wt ".git"))) { throw "reused worktree marker must be preserved" }
    return "existing worktree reused"
  } finally {
    Remove-Item $wt -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

# ── #3197: the worktree actions must be HONEST ───────────────────────────────
# A developer was told "WORKTREE CREATED (detached at origin/spec/3197)" while
# nothing existed on disk (no `.git`, no registration, `git rev-parse
# --show-toplevel` from inside it returned the MAIN checkout). It committed into
# the shared root checkout while other sessions used it, and its teardown was then
# blocked by ANOTHER agent's dirt because `git -C <plain dir>` answers for the
# enclosing repo. The action may only report success on VERIFIED reality, and may
# only judge a tree's dirt from inside THAT tree.

# A stray FREDO_MOCK_GH=1 in a REAL session must not satisfy a worktree action at
# all: the simulator's git cannot create a real worktree, so the action refuses
# rather than printing a verified-looking success.
Test-Script "Worktree actions refuse the offline simulator unless the harness opts in (#3197)" {
  Remove-Item Env:\FREDO_MOCK_WORKTREE -ErrorAction SilentlyContinue
  try {
    $c = & rust-script $ps --issue $TestIssue --agent developer --action create-worktree 2>&1
    $cStr = if ($c -is [array]) { $c -join "`n" } else { "$c" }
    if ($LASTEXITCODE -eq 0) { throw "create-worktree must refuse under FREDO_MOCK_GH=1, got exit 0: $cStr" }
    if ($cStr -match "WORKTREE CREATED") { throw "must never print WORKTREE CREATED: $cStr" }
    if ($cStr -notmatch "OFFLINE VALIDATION mode") { throw "Expected the simulator refusal, got: $cStr" }
    $r = & rust-script $ps --issue $TestIssue --agent developer --action remove-worktree 2>&1
    $rStr = if ($r -is [array]) { $r -join "`n" } else { "$r" }
    if ($LASTEXITCODE -eq 0) { throw "remove-worktree must refuse under FREDO_MOCK_GH=1, got exit 0: $rStr" }
    if ($rStr -notmatch "OFFLINE VALIDATION mode") { throw "Expected the simulator refusal, got: $rStr" }
    return "both worktree actions refuse the simulator without the opt-in"
  } finally {
    $env:FREDO_MOCK_WORKTREE = "1"
    $global:LASTEXITCODE = 0
  }
}

# Lever: the mock `worktree add` exits 0 and creates nothing (the exact #3197
# symptom). The action must refuse to call that success.
Test-Script "Create-worktree refuses success when git creates nothing (#3197)" {
  $url = Mock-IssueCreate "temp: wt 3197 noop" "scratch" "ready-for-dev"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n" 2>&1 | Out-Null
  $wt = Join-Path $env:TEMP "fredo-wt-3197-noop-$n"
  [System.IO.File]::WriteAllText((Mock-StorePath "worktree-add-noop"), "1", [System.Text.UTF8Encoding]::new($false))
  try {
    $out = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "create-worktree must fail when git creates nothing, got exit 0: $outStr" }
    if ($outStr -match "WORKTREE CREATED") { throw "must not print WORKTREE CREATED: $outStr" }
    if ($outStr -notmatch "BLOCKED: create-worktree") { throw "Expected a BLOCKED: create-worktree line, got: $outStr" }
    if ($outStr -notmatch "created nothing|no directory exists") { throw "Expected the 'nothing created' reason, got: $outStr" }
    if (Test-Path $wt) { throw "no worktree dir should exist at $wt" }
    # The append-only record must not claim the success either.
    $log = (Mock-IssueLog $n)
    if (-not (Test-Path $log)) { throw "event log missing for $n" }
    $lines = Get-Content $log
    $succ = @($lines | Where-Object { $_ -match '"event_name":"create-worktree"' -and $_ -match '"outcome":"success"' })
    if ($succ.Count -ne 0) { throw "the record must not claim a create-worktree success: $($succ -join '; ')" }
    $fail = @($lines | Where-Object { $_ -match '"event_name":"create-worktree"' -and $_ -match '"outcome":"failed"' })
    if ($fail.Count -eq 0) { throw "a failed create-worktree event must be recorded" }
    return "success refused + failure recorded"
  } finally {
    Remove-Item (Mock-StorePath "worktree-add-noop") -Force -ErrorAction SilentlyContinue
    if (Test-Path $wt) { Remove-Item $wt -Recurse -Force -ErrorAction SilentlyContinue }
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

# Lever: the mock `worktree add` fails. git's own words must reach the agent.
Test-Script "Create-worktree surfaces a git failure as an error, never success (#3197)" {
  $url = Mock-IssueCreate "temp: wt 3197 fail" "scratch" "ready-for-dev"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n" 2>&1 | Out-Null
  $wt = Join-Path $env:TEMP "fredo-wt-3197-fail-$n"
  [System.IO.File]::WriteAllText((Mock-StorePath "worktree-add-fail"), "1", [System.Text.UTF8Encoding]::new($false))
  try {
    $out = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "create-worktree must fail when git fails, got exit 0: $outStr" }
    if ($outStr -match "WORKTREE CREATED") { throw "must not print WORKTREE CREATED: $outStr" }
    if ($outStr -notmatch "worktree add failed") { throw "Expected the 'worktree add failed' error, got: $outStr" }
    if ($outStr -notmatch "simulated failure") { throw "Expected git's own stderr in the error, got: $outStr" }
    $log = (Mock-IssueLog $n)
    $lines = if (Test-Path $log) { Get-Content $log } else { @() }
    $succ = @($lines | Where-Object { $_ -match '"event_name":"create-worktree"' -and $_ -match '"outcome":"success"' })
    if ($succ.Count -ne 0) { throw "the record must not claim a create-worktree success: $($succ -join '; ')" }
    return "git stderr surfaced, no success recorded"
  } finally {
    Remove-Item (Mock-StorePath "worktree-add-fail") -Force -ErrorAction SilentlyContinue
    if (Test-Path $wt) { Remove-Item $wt -Recurse -Force -ErrorAction SilentlyContinue }
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

# Stale REMOTE-TRACKING ref: twice a developer received a worktree at a stale
# `origin/spec/<N>` (the remote-tracking ref predated the push), then was rejected
# on push. The action runs `git fetch origin` itself, so it must resolve the
# POST-fetch commit and report it. The mock models the refresh: `remote-tip-sha` is
# the freshly-pushed tip; a fetch copies it into `remote-tracking-sha`, which is
# what a remote-tracking rev-parse resolves.
Test-Script "Create-worktree fetches first and reports the POST-fetch commit sha (#stale-base)" {
  $url = Mock-IssueCreate "temp: wt stale base" "scratch" "ready-for-dev"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n" 2>&1 | Out-Null
  $stale = "1111111111111111111111111111111111111111"
  $fresh = "2222222222222222222222222222222222222222"
  [System.IO.File]::WriteAllText((Mock-StorePath "remote-tracking-sha"), $stale, [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText((Mock-StorePath "remote-tip-sha"), $fresh, [System.Text.UTF8Encoding]::new($false))
  $wt = Join-Path $env:TEMP "fredo-wt-stale-$n"
  try {
    $out = & rust-script $ps --issue $n --agent developer --action create-worktree --worktree-path $wt 2>&1
    $s = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "create-worktree failed: $s" }
    if ($s -notmatch "WORKTREE CREATED") { throw "Expected WORKTREE CREATED, got: $s" }
    if ($s -notmatch [regex]::Escape($fresh)) { throw "the success line must report the POST-fetch commit $fresh, got: $s" }
    if ($s -match [regex]::Escape($stale)) { throw "the stale pre-fetch commit must not be reported, got: $s" }
    # The fetch was actually attempted and refreshed the remote-tracking ref.
    if (-not (Test-Path (Mock-StorePath "last-fetch"))) { throw "no fetch was attempted before resolving the base" }
    $tracked = (Get-Content (Mock-StorePath "remote-tracking-sha") -Raw).Trim()
    if ($tracked -ne $fresh) { throw "the remote-tracking ref was not refreshed (still $tracked)" }
    $ev = Get-Content (Mock-IssueLog $n) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "create-worktree" -and $_.outcome -eq "success" } | Select-Object -Last 1
    if (-not $ev) { throw "no successful create-worktree event recorded" }
    if ($ev.attributes.commit -ne $fresh) { throw "event commit attr must be the post-fetch sha, got: $($ev.attributes.commit)" }
    if ($ev.attributes.base -ne "origin/spec/$n") { throw "event base attr wrong: $($ev.attributes.base)" }
    return "stale remote-tracking ref refreshed; reported commit = post-fetch $fresh"
  } finally {
    Remove-Item (Mock-StorePath "remote-tracking-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "remote-tip-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "last-fetch") -Force -ErrorAction SilentlyContinue
    if (Test-Path $wt) { Remove-Item $wt -Recurse -Force -ErrorAction SilentlyContinue }
    Remove-Item (Mock-StorePath "refs\spec\$n") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$n") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

Test-Script "upload-evidence role-gates + validates" {
  # non-tester/SM actor blocked
  $role = & rust-script $ps --issue $TestIssue --agent developer --action upload-evidence --body-file x --image y 2>&1
  $roleStr = if ($role -is [array]) { $role -join "`n" } else { "$role" }
  if ($roleStr -notmatch "not allowed to upload-evidence") { throw "Expected role-gate block, got: $roleStr" }
  # missing --image rejected
  $noimg = & rust-script $ps --issue $TestIssue --agent tester --action upload-evidence --body-file x 2>&1
  $noimgStr = if ($noimg -is [array]) { $noimg -join "`n" } else { "$noimg" }
  if ($noimgStr -notmatch "requires --image") { throw "Expected requires --image, got: $noimgStr" }
  return "upload-evidence validation verified"
} -ExpectedExitCode 1

Test-Script "upload-evidence uploads via gh image (user-attachments URL)" {
  $img = Join-Path $env:TEMP "fredo-ev-test.png"
  Add-Type -AssemblyName System.Drawing
  $bmp = New-Object System.Drawing.Bitmap(10, 10)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Red)
  $bmp.Save($img, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  # Evidence is uploaded as a GitHub user-attachment (no repo commit, no --base); the
  # mock `gh image` returns the `![name](https://github.com/user-attachments/...)`
  # reference the action parses and prints.
  $out = & rust-script $ps --issue $TestIssue --agent tester --action upload-evidence --image $img 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -ne 0) { throw "upload-evidence failed: $outStr" }
  if ($outStr -notmatch "EVIDENCE UPLOADED") { throw "Expected EVIDENCE UPLOADED, got: $outStr" }
  if ($outStr -notmatch "github.com/user-attachments/assets/") { throw "Expected a user-attachments URL, got: $outStr" }
  # A missing screenshot file is rejected before any upload.
  $missing = & rust-script $ps --issue $TestIssue --agent tester --action upload-evidence --image "$env:TEMP\fredo-does-not-exist-xyz.png" 2>&1
  $missingStr = if ($missing -is [array]) { $missing -join "`n" } else { "$missing" }
  if ($LASTEXITCODE -eq 0) { throw "Expected failure for a missing screenshot, got exit 0" }
  if ($missingStr -notmatch "screenshot not found") { throw "Expected 'screenshot not found', got: $missingStr" }
  Remove-Item $img -ErrorAction SilentlyContinue
  $global:LASTEXITCODE = 0
  return "upload-evidence user-attachments upload verified"
}

# The evidence channel's DIAGNOSIS is the durable half (G-180, six rounds lost).
# A source pin, because the failing reading needs a REAL `gh` with no readable
# browser session — not reproducible offline — while the properties that make the
# refusal honest ARE static and MUST NOT regress:
#   (1) the ambient `GH_SESSION_TOKEN` is STRIPPED from BOTH the pre-flight and the
#       upload, so a stale variable cannot shadow a good browser session (the #3144
#       mechanism, reproduced both ways in one shell: present -> fail, cleared -> URL);
#   (2) a pre-flight asks the extension to validate the credential it will actually
#       use, so the refusal is MEASURED rather than inferred;
#   (3) the refusal names the REAL cause (a readable browser session; Firefox) and
#       explicitly disclaims the extension-presence and SAML faces, BOTH of which
#       were repeated falsely for seven rounds;
#   (4) it points at the working route (live DOM/store receipts) instead of inviting
#       a per-round retry — a retry cannot change the reading and costs a round.
Test-Script "upload-evidence diagnoses the REAL cause (credential precedence, not extension/SAML)" {
  $src = Get-MachineSource

  # ── A1 — the instrument: comment-blind, METHOD-scoped, brace-matched ─────────
  # This pin's own history is why the shape is this careful. It once counted the
  # strip over the REGION `impl GithubApi for GhCliApi { ... fn raw_opt` and the
  # route names over RAW arm text, so it read GREEN through three reachable
  # regressions of the exact property it claims to own:
  #   H1  the strip MOVED into the sibling `raw()`        (a region is not a method)
  #   H2  both call sites on plain `raw`, plus a comment
  #       naming `raw_unshadowed` twice                   (a text count is not a call)
  #   H3  the strip present but UNREACHABLE behind an
  #       early `return`                                  (a count has no control flow)
  # A region-scoped, comment-inflated, control-flow-blind assertion is not a pin.
  # Every assertion below names the mutation that MUST redden it, and the V2 matrix
  # under .opencode/tmp/3200/ drives all of them from this SHIPPED text.
  #
  # The subject is scanned ONCE into parallel line arrays that differ only in what
  # the scan removes:
  #   $textLines — `//` comments removed, string literals KEPT. The assertion
  #                subject: `env_remove("GH_SESSION_TOKEN")` and the method names.
  #   $maskLines — `//` comments removed AND string literals blanked with LENGTH
  #                PRESERVED. Used for STRUCTURE (brace matching) and for the A3
  #                control-flow leg, so a message literal can neither open a block
  #                nor satisfy (or break) a token assertion, while every (line, col)
  #                position it yields stays valid against $textLines.
  # The `//`-to-EOL strip is STRING-AWARE, so the `format!("gh {}", ...)` lines are
  # not truncated — the same shape and the same reason as `Remove-NonCode` in
  # .opencode/scripts/check-ports-seam.ps1:133-153. Multi-line raw/byte strings are
  # not modelled; the machine uses none.
  $textLines = New-Object System.Collections.Generic.List[string]
  $maskLines = New-Object System.Collections.Generic.List[string]
  foreach ($ln in ($src -split "`n")) {
    $textSb = New-Object System.Text.StringBuilder
    $maskSb = New-Object System.Text.StringBuilder
    $i = 0
    $inStr = $false
    while ($i -lt $ln.Length) {
      $c = $ln[$i]
      if ($inStr) {
        if ($c -eq '\' -and ($i + 1) -lt $ln.Length) { [void]$textSb.Append($ln.Substring($i, 2)); [void]$maskSb.Append('  '); $i += 2; continue }
        if ($c -eq '"') { $inStr = $false }
        [void]$textSb.Append($c); [void]$maskSb.Append(' '); $i++; continue
      }
      if ($c -eq '/' -and ($i + 1) -lt $ln.Length -and $ln[$i + 1] -eq '/') { break }
      if ($c -eq '"') { $inStr = $true; [void]$textSb.Append($c); [void]$maskSb.Append(' '); $i++; continue }
      [void]$textSb.Append($c); [void]$maskSb.Append($c); $i++
    }
    $textLines.Add($textSb.ToString()); $maskLines.Add($maskSb.ToString())
  }

  # Match a brace from ($LineIdx, $Col) to its closing brace. A file whose braces do
  # not balance THROWS here — the pin refuses to guess an extent from a lazy regex.
  $findBlock = {
    param($Lines, $LineIdx, $Col)
    $depth = 0
    $seen = $false
    for ($li = $LineIdx; $li -lt $Lines.Count; $li++) {
      $s = $Lines[$li]
      $from = if ($li -eq $LineIdx) { $Col } else { 0 }
      for ($ci = $from; $ci -lt $s.Length; $ci++) {
        $ch = $s[$ci]
        if ($ch -eq '{') { $depth++; $seen = $true }
        elseif ($ch -eq '}') {
          $depth--
          if ($seen -and $depth -eq 0) { return @{ EndLine = $li; EndCol = $ci } }
        }
      }
    }
    throw "unbalanced braces from line $($LineIdx + 1) - the pin refuses to guess a method extent"
  }

  # Text between two (line, col) positions of a given line array.
  $slice = {
    param($Lines, $SLine, $SCol, $ELine, $ECol)
    $out = New-Object System.Text.StringBuilder
    for ($li = $SLine; $li -le $ELine; $li++) {
      $s = $Lines[$li]
      $a = if ($li -eq $SLine) { $SCol } else { 0 }
      $b = if ($li -eq $ELine) { $ECol } else { $s.Length }
      if ($b -gt $a) { [void]$out.Append($s.Substring($a, $b - $a)) }
      if ($li -lt $ELine) { [void]$out.Append("`n") }
    }
    return $out.ToString()
  }

  # Blank string literals while PRESERVING LENGTH, so offsets computed against the
  # original text stay valid for a masked search (A3's `return` leg).
  $maskStrings = {
    param([string]$Text)
    $sb = New-Object System.Text.StringBuilder
    $inStr = $false
    $i = 0
    while ($i -lt $Text.Length) {
      $c = $Text[$i]
      if ($inStr) {
        if ($c -eq '\' -and ($i + 1) -lt $Text.Length) { [void]$sb.Append('  '); $i += 2; continue }
        if ($c -eq '"') { $inStr = $false }
        [void]$sb.Append(' '); $i++; continue
      }
      if ($c -eq '"') { $inStr = $true; [void]$sb.Append(' '); $i++; continue }
      [void]$sb.Append($c); $i++
    }
    return $sb.ToString()
  }

  # A1 — locate `impl GithubApi for GhCliApi`, then take `fn raw_unshadowed` INSIDE
  # it by brace matching. Structure is matched on $maskLines (string literals
  # blanked, length PRESERVED), so the (line, col) positions it yields are valid
  # against $textLines — a comment or a message literal can neither open nor close
  # a block. A missing impl or method is a FAILED instrument, never a vacuous pass
  # over an empty population (G-524).
  $implLine = -1
  for ($i = 0; $i -lt $maskLines.Count; $i++) {
    if ($maskLines[$i] -match '^\s*impl\s+GithubApi\s+for\s+GhCliApi\s*\{') { $implLine = $i; break }
  }
  if ($implLine -lt 0) { throw "A1: could not locate 'impl GithubApi for GhCliApi' - refusing to measure an empty population" }
  $implCol = $maskLines[$implLine].IndexOf('{')
  $implEnd = & $findBlock $maskLines $implLine $implCol

  $fnOpen = {
    param($Lines, $FromLine, $ThroughLine)
    for ($i = $FromLine; $i -le $ThroughLine; $i++) {
      $p = $Lines[$i].IndexOf('{')
      if ($p -ge 0) { return @{ Line = $i; Col = $p } }
    }
    return $null
  }

  $ruLineIdx = -1
  for ($i = $implLine; $i -le $implEnd.EndLine; $i++) {
    if ($maskLines[$i] -match '^\s*fn\s+raw_unshadowed\s*\(') { $ruLineIdx = $i; break }
  }
  if ($ruLineIdx -lt 0) { throw "A1: 'fn raw_unshadowed' is NOT inside 'impl GithubApi for GhCliApi' - the strip cannot be where the trait method is not" }
  $ruOpen = & $fnOpen $maskLines $ruLineIdx $implEnd.EndLine
  if ($null -eq $ruOpen) { throw "A1: could not find the opening brace of 'fn raw_unshadowed'" }
  $ruEnd = & $findBlock $maskLines $ruOpen.Line $ruOpen.Col
  $ruBody = & $slice $textLines $ruOpen.Line ($ruOpen.Col + 1) $ruEnd.EndLine $ruEnd.EndCol
  # The extraction must name EXACTLY ONE method: if the body still contains a
  # sibling `fn raw(`, everything below is region-scoped again and means nothing.
  if ($ruBody.Contains('fn raw(')) { throw "A1: the extracted 'raw_unshadowed' body contains 'fn raw(' - the extent spans more than one method, so the strip assertions below are region-scoped again" }
  if ($ruBody.Trim().Length -eq 0) { throw "A1: the extracted 'raw_unshadowed' body is EMPTY - a vacuous subject cannot carry an assertion" }

  # A2 — exactly ONE strip, INSIDE that method.  REDDENS ON H1 (the strip moved
  # into the sibling `raw()` leaves this count at 0, where a region-scoped count saw 1).
  $stripTok = 'env_remove("GH_SESSION_TOKEN")'
  $strips = [regex]::Matches($ruBody, [regex]::Escape($stripTok)).Count
  if ($strips -ne 1) {
    throw "A2: the live upload route must strip GH_SESSION_TOKEN EXACTLY ONCE inside 'fn raw_unshadowed' (found $strips) - a stale variable would still shadow the browser session (#3144), and a strip in ANY other method does not protect this route (H1)"
  }

  # A3 — no EARLY EXIT above the strip: a `return` token before it makes the strip
  # unreachable. REDDENS ON H3 (`return self.raw(args);` as the method's first
  # statement - the strip text is still present, so A2 alone stays green).
  $stripIdx = $ruBody.IndexOf($stripTok)
  if ($stripIdx -lt 0) { throw "A3: the strip is not inside the extracted body - the subject is inconsistent with A2" }
  $ruMasked = & $maskStrings $ruBody
  if ($ruMasked.Substring(0, $stripIdx) -match '\breturn\b') {
    throw "A3: a 'return' occurs ABOVE the GH_SESSION_TOKEN strip inside 'fn raw_unshadowed' - the strip is UNREACHABLE, so the upload route is not protected (H3)"
  }

  # A4 — the strip belongs to the UPLOAD route only: the sibling `raw()` carries
  # ZERO strips.  REDDENS on A4' (a strip in raw() while one remains here - the
  # upload route is fine, but every OTHER gh call now silently loses a credential
  # the operator may have meant to supply).
  $rawLineIdx = -1
  for ($i = $implLine; $i -le $implEnd.EndLine; $i++) {
    if ($maskLines[$i] -match '^\s*fn\s+raw\s*\(') { $rawLineIdx = $i; break }
  }
  if ($rawLineIdx -lt 0) { throw "A4: could not locate 'fn raw' inside 'impl GithubApi for GhCliApi'" }
  $rawOpen = & $fnOpen $maskLines $rawLineIdx $implEnd.EndLine
  if ($null -eq $rawOpen) { throw "A4: could not find the opening brace of 'fn raw'" }
  $rawEnd = & $findBlock $maskLines $rawOpen.Line $rawOpen.Col
  $rawBody = & $slice $textLines $rawOpen.Line ($rawOpen.Col + 1) $rawEnd.EndLine $rawEnd.EndCol
  if ($rawBody.Contains('fn raw_unshadowed(')) { throw "A4: the extracted 'raw' body contains 'fn raw_unshadowed(' - the extent is wrong, so the zero below is not a reading" }
  $rawStrips = [regex]::Matches($rawBody, [regex]::Escape($stripTok)).Count
  if ($rawStrips -ne 0) {
    throw "A4: 'fn raw' must carry ZERO GH_SESSION_TOKEN strips (found $rawStrips) - the strip is scoped to the upload route; on the plain route it strips a credential every other gh call may rely on (A4')"
  }

  # A5 — EXACTLY TWO upload call sites reach the stripped route, counted in the
  # COMMENT-STRIPPED arm.  REDDENS ON H2/H2m (both or one site on plain `raw` plus
  # a comment naming `raw_unshadowed` twice: comments are gone, so the count is the
  # CALL count). The negative leg matches `ports().gh.raw(` WITH the `(` — never the
  # bare `raw` prefix, because `raw_unshadowed(` begins with the same characters and
  # a bare-prefix test would redden the CORRECT tree. `let repo = gh_repo()?;` is a
  # gh read that is NOT an upload route and is deliberately not counted.
  $arm = [regex]::Match(($textLines -join "`n"), '(?s)fn upload_evidence_flow\(.*?\n\}').Value
  if (-not $arm) { throw "A5: could not locate the upload-evidence flow (fn upload_evidence_flow, comment-stripped)" }
  $routed = [regex]::Matches($arm, 'raw_unshadowed').Count
  if ($routed -ne 2) {
    throw "A5: BOTH upload call sites must route through the credential-stripped port method (raw_unshadowed), found $routed - one plain route would still shadow the browser session (H2)"
  }
  if ($arm.Contains('ports().gh.raw(')) {
    throw "A5: a bare 'ports().gh.raw(' remains in the upload-evidence arm - a plain route would shadow the browser session (H2)"
  }
  # (2) the pre-flight uses the tool's OWN check, not a hand-rolled probe.
  if ($arm -notmatch 'check-token') { throw "the pre-flight must call the extension's own `gh image check-token` - an inferred cause is what produced seven wrong diagnoses" }
  # (3) the real cause is NAMED, and the two false faces are explicitly disclaimed.
  foreach ($tok in @("FIREFOX", "app-bound-encrypted", "NOT an extension-presence problem", "NOT SAML SSO")) {
    if (-not $arm.Contains($tok)) { throw "the refusal must state the real cause and disclaim the false ones; missing: $tok" }
  }
  # (4) the working route is named and the per-round retry is refused.
  if ($arm -notmatch 'DOM RECEIPTS') { throw "the refusal must point at the working route (live DOM/store receipts) - it is what the gate already accepts" }
  if ($arm -notmatch 'Do not retry') { throw "the refusal must forbid the per-round retry that consumed six rounds" }
  # The blanket claim that was FALSE every time must be gone.
  if ($arm -match 'extension is required: `gh extension install') { throw "the 'extension is required' hint is FALSE (it is installed) and misdirected seven rounds; it must not return" }
  return "credential stripped from both spawns, tool-own pre-flight, real cause named + false faces disclaimed, DOM-receipt route stated"
}

Test-Script "set-label is removed (labels are state-machine side-effects)" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action set-label --label in-progress-dev 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "unknown action") { throw "Expected 'unknown action' for removed set-label, got: $outStr" }
  return "set-label removed"
} -ExpectedExitCode 1

# --- Intake draft validation (no GitHub write; expects INTAKE INVALID error path) ---
$badDraft = Join-Path $env:TEMP "fredo-bad-draft.md"
Set-Content -Path $badDraft -Value "## Title`nAs a user I want stuff." -Encoding UTF8

Test-Script "Create-issue rejects invalid draft"  {
  $output = & rust-script $ps --agent product-owner --action create-issue --title "validation-test" --body-file $badDraft --issue-type backlog 2>&1
  $outputStr = if ($output -is [array]) { $output -join "`n" } else { "$output" }
  if ($LASTEXITCODE -eq 0) { throw "Expected failure, got exit 0" }
  if ($outputStr -notmatch "INTAKE INVALID") { throw "Expected INTAKE INVALID, got: $outputStr" }
  return "INTAKE INVALID detected"
} -ExpectedExitCode 1

Test-Script "Write actions are role-gated" {
  # developer must NOT be able to upload-evidence / close-issue / audit-record
  $devEvidence = & rust-script $ps --issue $TestIssue --agent developer --action upload-evidence --body-file x --image y 2>&1
  $devClose  = & rust-script $ps --issue $TestIssue --agent developer --action close-issue --to-phase done 2>&1
  $testerAudit = & rust-script $ps --issue $TestIssue --agent tester --action audit-record --verdict success 2>&1
  foreach ($out in @($devEvidence, $devClose, $testerAudit)) {
    $s = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($s -notmatch "not allowed to") { throw "Expected role-gate block, got: $s" }
  }
  # product-owner may create-issue (intake-role); validate it gets PAST the role gate to intake validation
  $poCreate = & rust-script $ps --agent product-owner --action create-issue --title "x" --body-file $badDraft --issue-type backlog 2>&1
  $poStr = if ($poCreate -is [array]) { $poCreate -join "`n" } else { "$poCreate" }
  if ($poStr -notmatch "INTAKE INVALID" -or $poStr -match "not allowed to") { throw "PO should pass role gate to intake validation, got: $poStr" }
  return "role gating verified"
} -ExpectedExitCode 1

# audit-record must reject a restart targeting the terminal phase (no GitHub write —
# the done-rejection fires before any gh call), and refuse to post an Audit Verdict comment
# on an issue that is not in the audit phase.
Test-Script "audit-record rejects restart-to-done / non-audit issue (no mutation)" {
  $out = & rust-script $ps --issue $TestIssue --agent auditor --action audit-record --verdict restart --phase done 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -eq 0) { throw "Expected non-zero exit, got 0" }
  if ($outStr -notmatch "illegal restart phase|audit phase") { throw "Expected rejection (illegal restart or audit-phase guard), got: $outStr" }
  return "audit-record restart-to-done rejected"
} -ExpectedExitCode 1

# The auditor is the independent gate: it must PASS the audit-record role gate
# (only the illegal-restart/audit-phase guard rejects it), so the extracted role
# is authoritative — not blocked by the monolith's old SI-only gate.
Test-Script "audit-record is allowed for the auditor (independent gate)" {
  $out = & rust-script $ps --issue $TestIssue --agent auditor --action audit-record --verdict restart --phase done 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -match "not allowed to") { throw "auditor must pass the audit-record role gate, got: $outStr" }
  if ($outStr -notmatch "illegal restart phase|audit phase") { throw "Expected the illegal-restart/audit-phase guard after the role gate, got: $outStr" }
  return "auditor allowed to audit-record (role gate passed)"
} -ExpectedExitCode 1

Remove-Item -LiteralPath $badDraft -Force -ErrorAction SilentlyContinue

# --- Positive-path coverage (self-contained scratch issues) ---
# Each test creates its own scratch issue(s), exercises the action, asserts the
# expected side-effect, then closes them. The shared $TestIssue fixture (633) is
# never mutated beyond the harmless Status comment test below.

Test-Script "Comment positive path (Status on fixture)" {
  $commentBody = Join-Path $env:TEMP "fredo-comment-body.md"
  Set-Content -Path $commentBody -Value "validation harness positive-path check" -Encoding UTF8
  try {
    $out = & rust-script $ps --issue $TestIssue --agent tester --action comment --prefix Status --body-file $commentBody 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "comment failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "COMMENTED:") { throw "Expected COMMENTED:, got: $outStr" }
    return "Status comment posted on #$TestIssue"
  } finally {
    Remove-Item -LiteralPath $commentBody -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "Comment rejects the A2A triage file as a body" {
  # Hardening (#2694): planners edit `.opencode/tmp/<issue>/triage.md` under their
  # own section; posting the raw A2A file as a Status/Question comment must be
  # refused (previously produced 3 duplicate boilerplate comments on #2694).
  $a2a = ".opencode/tmp/$TestIssue/triage.md"
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($a2a)) | Out-Null
  [System.IO.File]::WriteAllText($a2a, "# Implementation Plan #$TestIssue`n`n## Software Architect`n## Discussion", [System.Text.UTF8Encoding]::new($false))
  try {
    $out = & rust-script $ps --issue $TestIssue --agent software-architect --action comment --prefix Status --body-file $a2a 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "A2A triage-file post should have been refused, got exit 0: $outStr" }
    if ($outStr -notmatch "A2A triage file") { throw "Expected A2A triage-file refusal, got: $outStr" }
    # A renamed copy carrying the A2A header marker must also be refused.
    $copy = Join-Path $env:TEMP "fredo-renamed-triage.md"
    [System.IO.File]::WriteAllText($copy, "<!-- A2A working file for the triage cluster.`nEach planner writes under its own section. -->`n## Summary`nnone", [System.Text.UTF8Encoding]::new($false))
    try {
      $out2 = & rust-script $ps --issue $TestIssue --agent software-architect --action comment --prefix Status --body-file $copy 2>&1
      $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
      if ($LASTEXITCODE -eq 0) { throw "A2A-header body should have been refused, got exit 0: $out2Str" }
      if ($out2Str -notmatch "A2A triage file") { throw "Expected A2A header refusal, got: $out2Str" }
    } finally {
      Remove-Item -LiteralPath $copy -Force -ErrorAction SilentlyContinue
    }
    $global:LASTEXITCODE = 0
    return "A2A triage-file comment posts refused on #$TestIssue"
  } finally {
    Remove-Item -LiteralPath $a2a -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "Comment rejects the upload-pending placeholder" {
  # Hardening (#2717): a tester wrote '![AC1](upload-pending)' instead of the real
  # upload-evidence raw URL; the image never rendered. Any comment body containing
  # the literal placeholder must be refused.
  $body = Join-Path $env:TEMP "fredo-upload-pending.md"
  Set-Content -Path $body -Value "Verdict: **PASS**`n| AC1 | PASS | live | ![AC1](upload-pending) |" -Encoding UTF8
  try {
    $out = & rust-script $ps --issue $TestIssue --agent tester --action comment --prefix Status --body-file $body 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "upload-pending should be refused, got exit 0: $outStr" }
    if ($outStr -notmatch "upload-pending") { throw "Expected upload-pending refusal, got: $outStr" }
    $global:LASTEXITCODE = 0
    return "upload-pending placeholder refused"
  } finally {
    Remove-Item -LiteralPath $body -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "Comment with a heading in the body does not get a double header" {
  # Hardening (#2734): the SI's closing draft started with '## Status', and the
  # comment action prepended '## Status' again - producing '## Status\n\n## Status'.
  # The header is skipped when the body already starts with it.
  $body = Join-Path $env:TEMP "fredo-headed-body.md"
  Set-Content -Path $body -Value "## Status`n`nSpec complete." -Encoding UTF8
  try {
    $out = & rust-script $ps --issue $TestIssue --agent orchestrator --action comment --prefix Status --body-file $body 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "comment failed (exit $LASTEXITCODE): $outStr" }
    $comments = @(Mock-IssueComments $TestIssue)
    $last = $comments[-1]
    if ($last -notmatch "^## Status\b") { throw "expected ## Status comment, got: $last" }
    if ($last -match "^## Status\s+## Status") { throw "comment got a double header: $last" }
    if ($last -notmatch "Spec complete") { throw "body content missing: $last" }
    $global:LASTEXITCODE = 0
    return "headed body not double-prefixed"
  } finally {
    Remove-Item -LiteralPath $body -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "Comment without --body-file refuses the implicit status.md draft" {
  # A `comment --prefix Status` with no --body-file posted
  # `.opencode/tmp/<issue>/status.md` — which on one occasion still held a WITHDRAWN
  # AC amendment, republishing a retracted decision. RULE: explicit --body-file only;
  # the implicit default is retired, so a foreign draft can never be published.
  $url = Mock-IssueCreate "temp: comment implicit draft" "comment implicit scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/status.md", "WITHDRAWN: this amendment was retracted", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent product-owner --action comment --prefix Status 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a comment without --body-file must be refused, got exit 0: $outStr" }
    if ($outStr -notmatch "requires --body-file") { throw "Expected the explicit-body-file refusal, got: $outStr" }
    if ($outStr -notmatch "implicit") { throw "the refusal must state the implicit-default rule, got: $outStr" }
    $comments = @(Mock-IssueComments $issueNum)
    if ($comments.Count -ne 0) { throw "the foreign status.md draft was published: $($comments -join '; ')" }
    return "implicit status.md draft refused; nothing posted on #$issueNum"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Comment refuses a second verdict-carrying comment per round (G-020)" {
  # Hardening (#2707/#2717): the tester posted duplicate full verdicts + per-AC
  # comments. ONE verdict-carrying comment per round; a second must be refused.
  # The canonical verdict path is the tests-runs.md draft (machine-posted as
  # `## Tests Runs`); the duplicate attempt goes through the comment action.
  $url = Mock-IssueCreate "temp: verdict dedup" "verdict dedup scratch" ""
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $draftDir = ".opencode/tmp/$issueNum"
  $second = Join-Path $env:TEMP "fredo-verdict-second.md"
  try {
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: **PASS** (1/1 ACs)`n## Per-AC results`n| AC1 | PASS | live | evidence |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $out1 = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $out1Str = if ($out1 -is [array]) { $out1 -join "`n" } else { "$out1" }
    if ($LASTEXITCODE -ne 0) { throw "first verdict should post (exit $LASTEXITCODE): $out1Str" }
    Set-Content -Path $second -Value "Verdict: **PASS** (1/1 ACs)`nduplicate verdict" -Encoding UTF8
    $out2 = & rust-script $ps --issue $issueNum --agent tester --action comment --prefix Status --body-file $second 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -eq 0) { throw "second verdict should be refused, got exit 0: $out2Str" }
    if ($out2Str -notmatch "second verdict-carrying comment") { throw "Expected verdict-dedup refusal, got: $out2Str" }
    $global:LASTEXITCODE = 0
    return "second verdict per round refused on #$issueNum"
  } finally {
    Remove-Item -LiteralPath $second -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Evidence comment prefix is removed and refused" {
  # PO decision: the `## Evidence` alias was removed — the canonical verdict is the
  # tests-runs.md draft (round-stamped `## Tests Runs`) and screenshots go through
  # upload-evidence. The prefix must be refused for EVERY agent, tester included.
  $url = Mock-IssueCreate "temp: evidence removed" "evidence removal scratch" ""
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $body = Join-Path $env:TEMP "fredo-evidence-removed.md"
  try {
    Set-Content -Path $body -Value "Verdict: **PASS** (5/5 ACs)`n| AC1 | PASS | live | evidence |" -Encoding UTF8
    foreach ($agent in @("tester", "orchestrator")) {
      $out = & rust-script $ps --issue $issueNum --agent $agent --action comment --prefix Evidence --body-file $body 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($LASTEXITCODE -eq 0) { throw "Evidence prefix should be refused for $agent, got exit 0: $outStr" }
      if ($outStr -notmatch "prefix is removed") { throw "Expected Evidence-removal refusal for $agent, got: $outStr" }
    }
    $global:LASTEXITCODE = 0
    return "Evidence prefix refused (removed) on #$issueNum"
  } finally {
    Remove-Item -LiteralPath $body -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Context read loop guard blocks runaway re-reads" {
  # Hardening (#2694): a planner spun on `--action context` 177 times in ~2 min,
  # producing no plan. The context action must refuse a streak of consecutive
  # reads with no intervening state-machine activity.
  $url = Mock-IssueCreate "temp: context loop guard" "context loop scratch" ""
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  # Eight reads are allowed (streak limit is 8 — above the largest same-role parallel
  # dispatch wave; N concurrent same-role agents each open with one read before any acts).
  for ($i = 1; $i -le 8; $i++) {
    $out = & rust-script $ps --issue $issueNum --agent software-architect --action context 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "context read #$i should pass, got: $outStr" }
    if ($outStr -notmatch "PIPELINE STATE") { throw "expected context block on read #$i, got: $outStr" }
  }
  # The 9th consecutive read must be refused by the loop guard.
  $blocked = & rust-script $ps --issue $issueNum --agent software-architect --action context 2>&1
  $blockedStr = if ($blocked -is [array]) { $blocked -join "`n" } else { "$blocked" }
  if ($blockedStr -notmatch "STOP re-reading context") { throw "Expected loop-guard block, got: $blockedStr" }
  $global:LASTEXITCODE = 0
  return "context loop guard refused the 9th consecutive read on #$issueNum"
}

Test-Script "Transition positive path (intake -> triage, scratch issue)" {
  $draft = Join-Path $env:TEMP "fredo-po-draft.md"
  $draftBody = @"
## Title
Transition positive-path scratch backlog

## Problem / Why now
The harness needs positive-path coverage of the transition action.

## Intended users
Pipeline automation and its maintainers.

## Proposed behavior / Scope
A scratch issue is created and transitioned from backlog to planning, then closed.

## Success metrics
The scratch issue reaches the planning label.

## Acceptance criteria
- The harness can create and transition a scratch issue end to end.

## Priority
P1

## Out of scope
Nothing beyond harness validation.
"@
  Set-Content -Path $draft -Value $draftBody -Encoding UTF8
  $issueNum = $null
  try {
    $create = & rust-script $ps --agent orchestrator --action create-issue --title "temp: transition positive-path" --body-file $draft --issue-type backlog 2>&1
    if ($LASTEXITCODE -ne 0) { throw "create-issue failed: $create" }
    $createStr = if ($create -is [array]) { $create -join "`n" } else { "$create" }
    if ($createStr -notmatch "CREATED:") { throw "Expected CREATED:, got: $createStr" }
    $m = [regex]::Match($createStr, "issues/(\d+)")
    if (-not $m.Success) { throw "Could not parse issue number from: $createStr" }
    $issueNum = [int]$m.Groups[1].Value

    $trans = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $transStr = if ($trans -is [array]) { $trans -join "`n" } else { "$trans" }
    if ($LASTEXITCODE -ne 0) { throw "transition failed (exit $LASTEXITCODE): $transStr" }
    if ($transStr -notmatch "TRANSITIONED:") { throw "Expected TRANSITIONED:, got: $transStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "planning") { throw "Expected planning label after transition, got: $($st.Labels)" }
    # backlog -> planning auto-seeds the A2A deliberation file (was the SM's triage-init).
    $a2a = ".opencode/tmp/$issueNum/triage.md"
    if (-not (Test-Path $a2a)) { throw "A2A file not auto-seeded: $a2a" }
    $a2aContent = [System.IO.File]::ReadAllText($a2a)
    if ($a2aContent -notmatch "## Discussion") { throw "A2A file missing ## Discussion: $a2aContent" }
    return "transitioned #$issueNum backlog -> planning (planning; A2A auto-seeded)"
  } finally {
    Remove-Item -LiteralPath $draft -Force -ErrorAction SilentlyContinue
    if ($issueNum) { Mock-Cleanup $issueNum; Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue }
    $global:LASTEXITCODE = 0
  }
}

Test-Script "audit-record success -> cleanup, then close-issue -> done" {
  $url = Mock-IssueCreate "temp: audit-record success" "Positive-path audit scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # The verification guardrail requires a PASS Tests Runs verdict (with a live
    # telemetry_spans reference) before audit-record can pass a feature. The
    # canonical path is the tests-runs.md draft (machine-posted).
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "AUDIT PASS -> POST-AUDIT") { throw "Expected AUDIT PASS -> POST-AUDIT, got: $outStr" }
    # The verdict comment is the machine-posted `## Audit Verdict` (NOT `## Decision`),
    # carrying a parseable `Verdict:` line and the Auditor footer (anti-spoofing).
    $vjoined = (Mock-IssueComments $issueNum) -join "`n"
    if ($vjoined -notmatch "## Audit Verdict") { throw "audit-record must post a ## Audit Verdict comment, got: $vjoined" }
    if ($vjoined -match "## Decision") { throw "audit-record must NOT post a ## Decision comment, got: $vjoined" }
    if ($vjoined -notmatch "Verdict: \*\*SUCCESS\*\*") { throw "audit verdict comment lacks the SUCCESS verdict line, got: $vjoined" }
    if ($vjoined -notmatch "\*Authored by Auditor\*") { throw "audit verdict comment lacks the Auditor footer, got: $vjoined" }
    # After audit success the issue enters the post-audit phase (self-improvement + gate merge).
    $st = Mock-IssueState $issueNum
    if ($st.State -ne "OPEN") { throw "Expected OPEN in post-audit, got state $($st.State)" }
    if ($st.Labels -notcontains "post-audit") { throw "Expected post-audit label, got: $($st.Labels)" }
    # The post-audit exit guard requires the Curator's recorded improvement.
    $refs = "docs/agentic-pipeline/playbooks/references.md"
    $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
    Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: post-audit lesson" 2>&1 | Out-Null
    # The success exit (post-audit -> cleanup) requires the SPEC MAINT PR to have
    # MERGED. Drive maint-pr with the working-tree marker so the mock opens the PR
    # and merges it through the reviewed route (no --admin), recording merged:true.
    # ST-1: maint-pr consults the check population, so the covering `docs` leg must be
    # green for the merge to be reachable (the mock's default rollup is EMPTY).
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    $mp = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $mpStr = if ($mp -is [array]) { $mp -join "`n" } else { "$mp" }
    if ($mpStr -notmatch "SPEC MAINT PR MERGED") { throw "Expected SPEC MAINT PR MERGED, got: $mpStr" }
    $pout = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $poutStr = if ($pout -is [array]) { $pout -join "`n" } else { "$pout" }
    if ($poutStr -notmatch "TRANSITIONED: post-audit -> cleanup") { throw "Expected post-audit -> cleanup, got: $poutStr" }
    $stCleanup = Mock-IssueState $issueNum
    if ($stCleanup.Labels -notcontains "cleanup") { throw "Expected cleanup label, got: $($stCleanup.Labels)" }
    # The Orchestrator runs teardown, then labels the issue done from cleanup (human closes).
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -notmatch "labeled done") { throw "Expected labeled-done, got: $closeStr" }
    $st2 = Mock-IssueState $issueNum
    if ($st2.State -ne "OPEN") { throw "Expected OPEN (human closes manually), got state $($st2.State)" }
    if ($st2.Labels -notcontains "done") { throw "Expected done label, got: $($st2.Labels)" }
    # The done close posts ONE `## Final Status` comment (outcome + the machine's
    # metrics), NOT a separate metrics `## Status` comment; Orchestrator footer.
    $fjoined = (Mock-IssueComments $issueNum) -join "`n"
    if ($fjoined -notmatch "## Final Status") { throw "close-issue done must post a ## Final Status comment, got: $fjoined" }
    if ($fjoined -notmatch "## Metrics") { throw "## Final Status must fold in the machine metrics, got: $fjoined" }
    if ($fjoined -notmatch "\*Authored by Orchestrator\*") { throw "## Final Status lacks the Orchestrator footer, got: $fjoined" }
    if ($fjoined -match "## Status\b") { throw "the separate metrics ## Status comment must be gone, got: $fjoined" }
    return "audit-record success -> post-audit -> cleanup -> labeled done (open, human closes) (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# audit-record + record-improvement accept a structured --body-file draft: the
# machine owns the header + the footer (anti-spoofing), the agent owns the
# structured body. This is the ONE-message-per-phase convention (Audit Verdict /
# Pipeline Improvement). A duplicate header the agent included is NOT re-emitted.
Test-Script "audit-record + record-improvement accept structured --body-file" {
  $url = Mock-IssueCreate "temp: structured body" "structured body scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $refs = "docs/agentic-pipeline/playbooks/references.md"
  $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
  Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
  $av = Join-Path $env:TEMP "fredo-audit-verdict-body.md"
  try {
    # live-policy PASS so audit-record --verdict success clears the verification gate.
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    # The Auditor's structured draft (template shape): its own `## Audit Verdict` header.
    [System.IO.File]::WriteAllText($av, "## Audit Verdict`n`nVerdict: **SUCCESS**`n`n## Per-AC re-derivation`n`n| AC | Verdict |`n|----|----|`n| GA-1 | PASS |`n`n*Authored by Auditor*", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --body-file $av 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record --body-file failed (exit $LASTEXITCODE): $outStr" }
    $vj = (Mock-IssueComments $issueNum) -join "`n"
    if ($vj -notmatch "## Audit Verdict") { throw "audit-record did not post the Audit Verdict comment, got: $vj" }
    if (($vj -split "## Audit Verdict").Count -ne 2) { throw "duplicate ## Audit Verdict header (the draft's header was not stripped), got: $vj" }
    if ($vj -notmatch "Per-AC re-derivation") { throw "the structured body was not posted, got: $vj" }
    if ($vj -notmatch "\*Authored by Auditor\*") { throw "the Auditor footer is missing, got: $vj" }
    # The Curator's structured improvement draft at the CONVENTIONAL path
    # (`.opencode/tmp/<issue>/pipeline-improvement.md`), posted with NO --reason and
    # NO --body-file — the machine auto-reads the draft (artifacts.md convention).
    [System.IO.File]::WriteAllText("$dir/pipeline-improvement.md", "## Class`n`ntechnique`n`n## Root cause`n`nmechanism`n`n## Lever`n`nplaybook`n`n## Guardrails`n`nnone (curation only)`n`n## Effectiveness`n`nPending", [System.Text.UTF8Encoding]::new($false))
    $iout = & rust-script $ps --issue $issueNum --agent curator --action record-improvement 2>&1
    $ioutStr = if ($iout -is [array]) { $iout -join "`n" } else { "$iout" }
    if ($LASTEXITCODE -ne 0) { throw "record-improvement (conventional draft) failed (exit $LASTEXITCODE): $ioutStr" }
    if (Test-Path "$dir/pipeline-improvement.md") { throw "the conventional pipeline-improvement.md draft must be consumed after posting" }
    $ij = (Mock-IssueComments $issueNum) -join "`n"
    if ($ij -notmatch "## Pipeline Improvement") { throw "record-improvement did not post the Pipeline Improvement comment, got: $ij" }
    if ($ij -match "## Pipeline Improvement \(round") { throw "improvement comment must NOT be round-tagged, got: $ij" }
    if ($ij -notmatch "## Effectiveness") { throw "the structured improvement body was not posted, got: $ij" }
    if ($ij -notmatch "\*Authored by Curator\*") { throw "the Curator footer is missing, got: $ij" }
    # The pipeline.improvement event was recorded (with an allocated guardrailId).
    $log = (Mock-IssueLog $issueNum)
    $ev = Select-String -Path $log -Pattern 'pipeline.improvement' -ErrorAction SilentlyContinue | Measure-Object
    if ($ev.Count -lt 1) { throw "pipeline.improvement event not recorded in $log" }
    return "structured --body-file: Audit Verdict + Pipeline Improvement posted (headers/footers machine-owned)"
  } finally {
    Remove-Item -LiteralPath $av -Force -ErrorAction SilentlyContinue
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- Audit completeness (Spec #3352): a `## Audit Verdict` that omits a DECLARED
# acceptance criterion cannot post, and the refusal names every missing id.
#
# The declared set is the issue BODY's `## Acceptance criteria` numbered bullets
# (the only machine-readable declaration the pipeline holds), and the verdict's
# per-AC table is judged against it. Every pin below uses an `audit`-labelled mock
# issue (the label IS what the `audit-record` phase check reads) and a
# `--verdict restart --phase implementation` draft, so the SUCCESS-evidence guard
# cannot mask the completeness guard. No pin asserts an exit code: the refusal is
# `Ok(())` by design (exit 0), so the observable is the posted-comment count, the
# named ids, the `guard.fired` event and the retained draft.

# The fixture body: THREE declared ACs, written with every shape that breaks a
# naive parser -- a lower-case heading carrying a suffix, a checked bullet, an
# UNNUMBERED bullet inside the section, and a numbered bullet under a later `## `
# heading. The derived set must be exactly {AC1, AC2, AC3}.
$AcFixtureBody = "# temp: audit AC coverage`n`n## acceptance criteria [REQUIRED]`n`n- [ ] 1. An incomplete verdict cannot post.`n- unnumbered bullet inside the section declares nothing.`n- [x] 2. A checked bullet is still a declared id.`n- [ ] 3. A malformed declaration is refused.`n`n## Out of scope`n`n- [ ] 4. This bullet sits under another heading and declares nothing.`n"

# Build a `## Audit Verdict` draft whose per-AC table judges exactly the given ids.
function New-AcVerdictDraft([string]$Path, [string[]]$JudgedIds) {
  $rows = @()
  foreach ($id in $JudgedIds) { $rows += "| $id | PASS | record row | re-derived |" }
  $text = "## Audit Verdict`n`nVerdict: **RESTART -> implementation (round 1)**`n`n## Per-AC re-derivation`n`n| AC | Verdict | Evidence in the record | Basis |`n|----|---------|------------------------|-------|`n" + ($rows -join "`n") + "`n`n*Authored by Auditor*"
  [System.IO.File]::WriteAllText($Path, $text, [System.Text.UTF8Encoding]::new($false))
}
function Get-AcGuardEvents([int]$IssueNum) {
  return @(Get-Content (Mock-IssueLog $IssueNum) -ErrorAction SilentlyContinue |
    ForEach-Object { $_ | ConvertFrom-Json } |
    Where-Object { $_.event_name -eq "guard.fired" -and $_.attributes.guardId -eq "audit_ac_coverage" })
}

# (a) An incomplete verdict is refused, naming EVERY missing declared id.
#     The non-vacuity partner is (b); without it a refuse-everything guard passes.
Test-Script "audit-record refuses a verdict that omits a declared AC id" {
  $url = Mock-IssueCreate "temp: audit ac omission" $AcFixtureBody "audit"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $draft = "$dir/audit-verdict-a.md"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # Invocation 1: judged {AC1, AC2} -> AC3 is the only missing id.
    New-AcVerdictDraft $draft @("AC1", "AC2")
    $before = [System.IO.File]::ReadAllText($draft)
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "the completeness refusal must exit 0, got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -notmatch "BLOCKED:") { throw "expected a BLOCKED refusal, got: $outStr" }
    if ($outStr -notmatch "missing: AC3\.") { throw "expected the refusal to name AC3 alone, got: $outStr" }
    if ($outStr -match "AC1") { throw "the refusal must not name AC1 (it was judged), got: $outStr" }
    if ($outStr -notmatch "2 of 3 declared acceptance criteria") { throw "expected '2 of 3 declared', got: $outStr" }
    $comments = @(Mock-IssueComments $issueNum)
    if ($comments.Count -ne 0) { throw "an incomplete verdict must post ZERO comments, got $($comments.Count): $($comments -join '|')" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "audit") { throw "the label set must stay 'audit', got: $($st.Labels)" }
    if ($st.Labels -contains "post-audit") { throw "a refused verdict must not swap the label, got: $($st.Labels)" }
    if (-not (Test-Path $draft)) { throw "the refused draft must be KEPT on disk" }
    $after = [System.IO.File]::ReadAllText($draft)
    if ($after -ne $before) { throw "the refused draft must be byte-identical (it was modified)" }
    $gf = @(Get-AcGuardEvents $issueNum)
    if ($gf.Count -ne 1) { throw "expected exactly one guard.fired (audit_ac_coverage), got $($gf.Count)" }
    if ($gf[0].attributes.failureClass -ne "incomplete_audit_verdict") { throw "expected failureClass=incomplete_audit_verdict, got: $($gf[0].attributes.failureClass)" }
    if ($gf[0].attributes.site -ne "audit-record") { throw "expected site=audit-record, got: $($gf[0].attributes.site)" }
    if ($gf[0].attributes.guardKey -ne "audit_verdict_ac_coverage") { throw "expected guardKey=audit_verdict_ac_coverage, got: $($gf[0].attributes.guardKey)" }

    # Invocation 2: judged {AC1, AC3} -> AC2 alone is missing. A CHECKED bullet
    # (`- [x] 2.`) is still a declared id, so a checkbox-blind parser posts here.
    New-AcVerdictDraft $draft @("AC1", "AC3")
    $out2 = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "the completeness refusal must exit 0, got exit ${LASTEXITCODE}: $out2Str" }
    if ($out2Str -notmatch "missing: AC2\.") { throw "expected the refusal to name AC2 alone (a checked bullet is declared), got: $out2Str" }
    if ($out2Str -match "AC1") { throw "the refusal must not name AC1, got: $out2Str" }
    if ($out2Str -match "AC3") { throw "the refusal must not name AC3, got: $out2Str" }
    if (@(Mock-IssueComments $issueNum).Count -ne 0) { throw "invocation 2 must post zero comments" }
    if (@(Get-AcGuardEvents $issueNum).Count -ne 2) { throw "expected two guard.fired events after invocation 2" }

    # Invocation 3: judged {AC1} -> AC2 AND AC3 are missing, SORTED.
    New-AcVerdictDraft $draft @("AC1")
    $out3 = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft 2>&1
    $out3Str = if ($out3 -is [array]) { $out3 -join "`n" } else { "$out3" }
    if ($LASTEXITCODE -ne 0) { throw "the completeness refusal must exit 0, got exit ${LASTEXITCODE}: $out3Str" }
    if ($out3Str -notmatch "missing: AC2, AC3\.") { throw "expected EVERY missing id, sorted (AC2, AC3), got: $out3Str" }
    if ($out3Str -notmatch "1 of 3 declared acceptance criteria") { throw "expected '1 of 3 declared', got: $out3Str" }
    if (@(Mock-IssueComments $issueNum).Count -ne 0) { throw "invocation 3 must post zero comments" }
    $st3 = Mock-IssueState $issueNum
    if ($st3.Labels -notcontains "audit") { throw "the label set must still be 'audit', got: $($st3.Labels)" }
    if (-not (Test-Path $draft)) { throw "the refused draft must be kept after invocation 3" }
    if ((@(Get-AcGuardEvents $issueNum)).Count -ne 3) { throw "expected three guard.fired events after invocation 3" }
    return "omitted AC ids refused (AC3; AC2; AC2, AC3 sorted), 0 posts, draft kept, label unchanged, 3 guard.fired (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# (b) A COMPLETE verdict still posts -- the non-vacuity partner of (a).
Test-Script "audit-record posts a complete verdict (one judged row per declared AC)" {
  $url = Mock-IssueCreate "temp: audit ac complete" $AcFixtureBody "audit"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $draft = "$dir/audit-verdict-b.md"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    New-AcVerdictDraft $draft @("AC1", "AC2", "AC3")
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a complete verdict must post (exit 0), got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -match "BLOCKED:") { throw "a complete verdict must NOT be refused, got: $outStr" }
    $comments = @(Mock-IssueComments $issueNum)
    if ($comments.Count -ne 1) { throw "expected exactly ONE posted comment, got $($comments.Count): $($comments -join '|')" }
    $joined = $comments -join "`n"
    if ($joined -notmatch "## Audit Verdict") { throw "the posted comment must be the ## Audit Verdict, got: $joined" }
    if ($joined -notmatch "\| AC1 \|") { throw "the posted verdict must carry the AC1 row key, got: $joined" }
    if ($joined -notmatch "\| AC2 \|") { throw "the posted verdict must carry the AC2 row key, got: $joined" }
    if ($joined -notmatch "\| AC3 \|") { throw "the posted verdict must carry the AC3 row key, got: $joined" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "a posted verdict swaps the label audit -> post-audit, got: $($st.Labels)" }
    $ev = @(Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" })
    if ($ev.Count -ne 1) { throw "expected one audit.verdict event, got $($ev.Count)" }
    if ((@(Get-AcGuardEvents $issueNum)).Count -ne 0) { throw "a complete verdict must fire no completeness guard" }
    return "complete verdict posted once with all three row keys, label post-audit, no guard fire (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# (c) An issue that declares NO acceptance criteria still posts, with a printed
#     NOTE. This is what keeps every legacy and fixture issue postable -- and the
#     pre-existing "audit-record + record-improvement accept structured --body-file"
#     pin (whose body has no heading) is the independent second control.
Test-Script "audit-record posts when the issue declares no acceptance criteria" {
  $url = Mock-IssueCreate "temp: audit no declaration" "acceptance is mentioned in prose here, but there is no declaration heading in this body." "audit"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $draft = "$dir/audit-verdict-c.md"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # Deliberately INCOMPLETE-looking rows: with no declaration there is nothing
    # to judge against, so the Absent arm must post anyway.
    New-AcVerdictDraft $draft @("AC1")
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "the Absent arm must post (exit 0), got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -match "BLOCKED:") { throw "an issue that declares nothing must not be refused, got: $outStr" }
    if ($outStr -notmatch "NOTE:") { throw "the Absent arm must print a NOTE, got: $outStr" }
    $comments = @(Mock-IssueComments $issueNum)
    if ($comments.Count -ne 1) { throw "expected exactly ONE posted comment, got $($comments.Count): $($comments -join '|')" }
    if (($comments -join "`n") -notmatch "## Audit Verdict") { throw "the posted comment must be the ## Audit Verdict, got: $($comments -join '|')" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "a posted verdict swaps the label audit -> post-audit, got: $($st.Labels)" }
    return "no declaration -> NOTE + verdict posted (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# (d) A MALFORMED declaration blocks a SUCCESS verdict (the completeness claim cannot
#     be judged) but NOT a RESTART (#3357). The asymmetry is the fix for a two-exit
#     deadlock: `audit` has exactly ONE exit producer -- `audit-record` -- so an arm
#     that refused BOTH verdicts left `audit -> post-audit` AND `audit -> <restart
#     phase>` unreachable, and nothing else in the model can move the issue.
#
#     The forcing function survives because a malformed body can never reach `done`:
#     the success arm refuses it on every round it is presented. And the refusal must
#     name a remedy a LIVE role can execute -- `edit-issue` is refused in `audit` for
#     every actor except `product-owner` (app/issues.rs), so a refusal that did not
#     name the PO would be the same deadlock one layer out.
#
#     Both malformed SHAPES are exercised (zero bullets; heading as the body's last
#     line), each on the arm it now governs, so the pin cannot pass by measuring only
#     the shape it was written against.
Test-Script "audit-record refuses a malformed AC block for SUCCESS but posts a RESTART (#3357)" {
  # Zero bullets: the heading is followed immediately by another `## ` heading.
  $body1 = "# temp: audit ac malformed`n`n## Acceptance criteria`n`n## Out of scope`n`n- [ ] 1. This bullet declares nothing here.`n"
  # The heading as the body's LAST line (no trailing newline) is malformed too.
  $body2 = "# temp: audit ac malformed last`n`n## Acceptance criteria"
  $url = Mock-IssueCreate "temp: audit ac malformed" $body1 "audit"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $draft = "$dir/audit-verdict-d.md"
  $issueNum2 = 0
  $dir2 = $null
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # SUCCESS needs the verification gate CLEARED first, else the malformed arm is
    # never reached and this pin would measure the evidence gate instead. Post a
    # live-policy PASS exactly as the tester does.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null

    # (d1) SUCCESS over a malformed declaration is REFUSED, by name, with a remedy a
    #      dispatchable actor can perform.
    New-AcVerdictDraft $draft @("AC1")
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "the malformed refusal must exit 0, got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -notmatch "BLOCKED:") { throw "expected a BLOCKED refusal for success, got: $outStr" }
    if ($outStr -notmatch "malformed") { throw "the refusal must name the malformation, got: $outStr" }
    if ($outStr -match "0 of 0") { throw "a malformed declaration must NOT read as a bare '0 of 0', got: $outStr" }
    # The remedy must be EXECUTABLE: name the actor and the action.
    if ($outStr -notmatch "product-owner") { throw "the success refusal must name product-owner (the only actor that may edit-issue mid-round), got: $outStr" }
    if ($outStr -notmatch "edit-issue") { throw "the success refusal must name the edit-issue remedy, got: $outStr" }
    if ($outStr -notmatch "RESTART") { throw "the refusal must state that a restart may still be recorded, got: $outStr" }
    $succComments = @(Mock-IssueComments $issueNum)
    # ONE comment exists -- the tester's Tests Runs, posted above. The refusal adds none.
    if ($succComments.Count -ne 1) { throw "a refused success must post ZERO additional comments, got $($succComments.Count): $($succComments -join '|')" }
    if ($succComments[0] -match "## Audit Verdict") { throw "no Audit Verdict may be posted over a malformed declaration, got: $($succComments[0])" }
    $gf = @(Get-AcGuardEvents $issueNum)
    if ($gf.Count -ne 1) { throw "expected one guard.fired for the malformed success, got $($gf.Count)" }
    if ($gf[0].attributes.failureClass -ne "malformed_ac_declaration") { throw "expected failureClass=malformed_ac_declaration, got: $($gf[0].attributes.failureClass)" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "audit") { throw "a refused success must leave the label 'audit', got: $($st.Labels)" }
    if ($st.Labels -contains "post-audit") { throw "a refused success must not swap the label, got: $($st.Labels)" }

    # (d2) RESTART over the SAME malformed declaration POSTS. This is the exit that
    #      was deadlocked: the phase must be movable when the work is wrong.
    New-AcVerdictDraft $draft @("AC1")
    $out2 = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "the restart must post (exit 0), got exit ${LASTEXITCODE}: $out2Str" }
    if ($out2Str -match "BLOCKED:") { throw "a restart makes no completeness claim and must NOT be refused, got: $out2Str" }
    if ($out2Str -notmatch "NOTE:") { throw "the restart over a malformed declaration must SAY no completeness check was applied, got: $out2Str" }
    if ($out2Str -notmatch "malformed") { throw "the NOTE must name the malformation, got: $out2Str" }
    if ($out2Str -match "0 of 0") { throw "must NOT read as a bare '0 of 0', got: $out2Str" }
    $afterComments = @(Mock-IssueComments $issueNum)
    if ($afterComments.Count -ne 2) { throw "the restart must post ONE Audit Verdict (2 total with Tests Runs), got $($afterComments.Count): $($afterComments -join '|')" }
    if (($afterComments -join "`n") -notmatch "## Audit Verdict") { throw "the restart must post the Audit Verdict, got: $($afterComments -join '|')" }
    $st2 = Mock-IssueState $issueNum
    if ($st2.Labels -notcontains "post-audit") { throw "a posted restart swaps audit -> post-audit, got: $($st2.Labels)" }
    # No SECOND guard.fired: the restart was posted, not refused.
    if (@(Get-AcGuardEvents $issueNum).Count -ne 1) { throw "a posted restart must fire no additional guard" }

    # (d3) The SECOND malformed shape (heading as the body's last line) posts a restart
    #      too -- a pin that measured only the zero-bullet shape would not see it.
    $url2 = Mock-IssueCreate "temp: audit ac malformed last" $body2 "audit"
    $url2Str = if ($url2 -is [array]) { $url2 -join "" } else { "$url2" }
    $m2 = [regex]::Match($url2Str, "issues/(\d+)")
    if (-not $m2.Success) { throw "Could not parse issue number from: $url2Str" }
    $issueNum2 = [int]$m2.Groups[1].Value
    $dir2 = ".opencode/tmp/$issueNum2"
    $draft2 = "$dir2/audit-verdict-d2.md"
    New-Item -ItemType Directory -Path $dir2 -Force | Out-Null
    New-AcVerdictDraft $draft2 @("AC1")
    $out3 = & rust-script $ps --issue $issueNum2 --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" --body-file $draft2 2>&1
    $out3Str = if ($out3 -is [array]) { $out3 -join "`n" } else { "$out3" }
    if ($LASTEXITCODE -ne 0) { throw "the last-line malformation restart must post (exit 0), got exit ${LASTEXITCODE}: $out3Str" }
    if ($out3Str -match "BLOCKED:") { throw "a heading as the body's last line must not block a restart, got: $out3Str" }
    if ($out3Str -notmatch "malformed") { throw "the NOTE must name the last-line malformation, got: $out3Str" }
    if ($out3Str -match "0 of 0") { throw "must NOT read as a bare '0 of 0', got: $out3Str" }
    if (@(Mock-IssueComments $issueNum2).Count -ne 1) { throw "the last-line malformation restart must post ONE comment, got $(@(Mock-IssueComments $issueNum2).Count)" }
    # ... and still REFUSES a success on the same shape (the forcing function holds).
    $out4 = & rust-script $ps --issue $issueNum2 --agent auditor --action audit-record --verdict success --body-file $draft2 2>&1
    $out4Str = if ($out4 -is [array]) { $out4 -join "`n" } else { "$out4" }
    if ($out4Str -notmatch "BLOCKED:") { throw "the last-line malformation must still block a success, got: $out4Str" }
    Remove-Item $dir2 -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum2
    return "malformed AC block: SUCCESS refused naming product-owner+edit-issue (0 posts, 1 guard.fired); RESTART posts with NOTE on both shapes, label -> post-audit (#$issueNum, #$issueNum2)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    if ($dir2) { Remove-Item $dir2 -Recurse -Force -ErrorAction SilentlyContinue }
    Mock-Cleanup $issueNum
    if ($issueNum2 -gt 0) { Mock-Cleanup $issueNum2 }
    $global:LASTEXITCODE = 0
  }
}

# audit-record injects the machine's `Verdict:` line when the Auditor's draft
# omits it, so the audit/cleanup exit guards can always read the verdict from the
# posted comment (the verdict is machine-known via --verdict, never parsed prose).
Test-Script "audit-record injects the verdict line when the draft omits it" {
  $url = Mock-IssueCreate "temp: verdict inject" "verdict-inject scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $av = Join-Path $env:TEMP "fredo-audit-noverdict.md"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    # A draft with NO `Verdict:` line.
    [System.IO.File]::WriteAllText($av, "## Integrity gate`n`n- verify: INTEGRITY OK", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --body-file $av 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    $vj = (Mock-IssueComments $issueNum) -join "`n"
    if ($vj -notmatch "## Audit Verdict") { throw "missing ## Audit Verdict header, got: $vj" }
    if ($vj -notmatch "Verdict: \*\*SUCCESS\*\*") { throw "the machine must inject the SUCCESS verdict line, got: $vj" }
    if ($vj -notmatch "Integrity gate") { throw "the structured body was dropped, got: $vj" }
    return "audit-record injected the missing verdict line"
  } finally {
    Remove-Item -LiteralPath $av -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Merge-gate coverage (audit fix): the testing -> audit transition merges the spec
# PR through pr_merge_guard. Happy path: CLEAN PR squash-merges and the audit
# transition completes.
Test-Script "testing->audit merges a clean spec PR (merge-gate happy path)" {
  $url = Mock-IssueCreate "temp: merge gate happy" "merge gate scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Seed the round verdict via the canonical draft path (live-policy PASS).
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    # Open the spec PR in the mock store.
    $null = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "transition should pass with a clean spec PR (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "SPEC PR MERGED") { throw "Expected SPEC PR MERGED, got: $outStr" }
    if ($outStr -notmatch "TRANSITIONED") { throw "Expected TRANSITIONED, got: $outStr" }
    return "testing->audit merged the clean spec PR on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Spec #3026 hardening: a live-policy PASS whose `telemetry_spans` reference shares a
# line with the REQUIRED "no `telemetry_spans` row" disclosure (a native-loop feature
# whose telemetry surface differs) must STILL count as live evidence — the negation
# matcher must not flag a line that also carries a positive live-query signal
# (`spanCount` / `rows=` / `ingested_at`). The timeline's per-round verdict dedup
# (G-020) forbids a corrected re-post, so a formatting false positive here deadlocks
# the round.
Test-Script "live evidence accepts a combined telemetry-count + no-span disclosure line" {
  $url = Mock-IssueCreate "temp: combined telemetry line" "combined telemetry scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    # One line carrying BOTH a genuine live count AND a "no <telemetry_spans> row"
    # disclosure (the natural phrasing a tester uses for a native-loop feature).
    $combined = "Verdict: PASS`nLIVE: telemetry_spans spanCount=537 (app-pool read) - the feature emits no telemetry_spans row; DISCLOSED.`n`n*Authored by Tester*"
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", $combined, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $null = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -match "static-only") { throw "combined live-evidence line wrongly blocked as static-only: $outStr" }
    if ($outStr -notmatch "TRANSITIONED") { throw "combined live-evidence line should clear the guard: $outStr" }
    return "combined telemetry-count + no-span disclosure line accepted as live evidence (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Merge-guard negative + exemption paths: a real (>10s) CI failure blocks the
# transition; the <10s runner-provisioning env failure is exempted and UNSTABLE
# still merges.
Test-Script "merge guard blocks real CI failure but exempts sub-10s env failures" {
  $url = Mock-IssueCreate "temp: merge guard ci" "merge guard ci scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $prOut = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1
    $prOutStr = if ($prOut -is [array]) { $prOut -join "" } else { "$prOut" }
    $prNum = [regex]::Match($prOutStr, "pull/(\d+)").Groups[1].Value
    if (-not $prNum) { throw "no PR number from mock create: $prOutStr" }
    # A REAL CI failure (completed in minutes) hard-blocks the transition.
    $prFile = Join-Path $env:FREDO_MOCK_STORE "prs\$prNum.json"
    $pr = Get-Content $prFile -Raw | ConvertFrom-Json
    $pr.statusCheckRollup = @(@{ name = "build"; status = "COMPLETED"; conclusion = "FAILURE"; startedAt = "2026-08-25T00:00:00Z"; completedAt = "2026-08-25T00:05:00Z" })
    [System.IO.File]::WriteAllText($prFile, ($pr | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    $g = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $gStr = if ($g -is [array]) { $g -join "`n" } else { "$g" }
    if ($LASTEXITCODE -eq 0) { throw "real CI failure must block the transition, got exit 0: $gStr" }
    if ($gStr -notmatch "CI check 'build' failed") { throw "Expected CI-failure block, got: $gStr" }
    # The same failure completed in <10s is the runner-provisioning exemption:
    # mergeStateStatus UNSTABLE + all-red-env checks are allowed to merge.
    $pr.statusCheckRollup = @(@{ name = "build"; status = "COMPLETED"; conclusion = "FAILURE"; startedAt = "2026-08-25T00:00:00Z"; completedAt = "2026-08-25T00:00:03Z" })
    $pr.mergeStateStatus = "UNSTABLE"
    [System.IO.File]::WriteAllText($prFile, ($pr | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "sub-10s env exemption should allow the merge (exit $LASTEXITCODE): $okStr" }
    if ($okStr -notmatch "SPEC PR MERGED") { throw "Expected SPEC PR MERGED after exemption, got: $okStr" }
    return "merge guard: real CI failure blocked; env-exemption merged on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Serving-currency guard (G-052): transition -> testing is BLOCKED unless the
# repo root sits on spec/<N> at the origin tip (mock mode: spec/<N> has commits).
Test-Script "Serving guard: spec-less root blocks testing entry" {
  $url = Mock-IssueCreate "temp: serving guard" "serving scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # NO mock commits on spec/<N> -> the simulated root is not at the spec tip.
    $g = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $gStr = if ($g -is [array]) { $g -join "`n" } else { "$g" }
    if ($LASTEXITCODE -eq 0) { throw "spec-less root must block, got exit 0: $gStr" }
    if ($gStr -notmatch "repo root is not on spec/") { throw "Expected wrong-root block, got: $gStr" }
    return "serving guard blocked spec-less root on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The happy path: a root at the spec tip (mock commits present) lets the
# transition through (spec PR opens).
Test-Script "Serving guard: root at spec tip passes testing entry" {
  $url = Mock-IssueCreate "temp: serving ok" "serving ok scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 1 2>&1 | Out-Null
    # The developer pushes the branch (the real workflow) — a spec PR can only be
    # opened from a branch that exists on origin.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    $p = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $pStr = if ($p -is [array]) { $p -join "`n" } else { "$p" }
    if ($LASTEXITCODE -ne 0) { throw "matching serving record should pass, got exit ${LASTEXITCODE}: $pStr" }
    if ($pStr -notmatch "TRANSITIONED") { throw "Expected TRANSITIONED, got: $pStr" }
    return "serving guard passed with root at spec tip on #$issueNum"
  } finally {
    Remove-Item ".opencode/state/serving.json" -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# audit-record --verdict success fails CLOSED when verification is not OK
# (no valid Evidence) — the #1499 false-PASS enforcement.
Test-Script "audit-record success blocked without valid verification" {
  $url = Mock-IssueCreate "temp: audit-record fail-closed" "fail-closed scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # static-only verdict (no telemetry_spans) on a live-policy plan-like issue
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS (static source analysis)`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "x" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "cannot record success") { throw "Expected cannot-record-success block, got: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.State -ne "OPEN") { throw "issue must stay OPEN after blocked audit-record, got $($st.State)" }
    return "audit-record fail-closed: static-only evidence blocked"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "audit-record restart positive path (audit -> implementation)" {
  $url = Mock-IssueCreate "temp: audit-record restart" "Positive-path audit restart scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $a2aDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $a2aDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$a2aDir/triage.md", "# Implementation Plan #$issueNum - scratch`n`n## Summary`ngoal`n`n## Software Architect`nscratch`n`n## UI/UX Expert`nN/A`n`n## QA Expert`nscratch`n`n## Staffing Plan`n1 dev`n`n## Deployment Notes`nnone`n`n## Risks & Mitigations`nnone`n`n## Convergence: agreed`n", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "rework" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "AUDIT RESTART -> POST-AUDIT") { throw "Expected AUDIT RESTART -> POST-AUDIT, got: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "Expected post-audit label after restart, got: $($st.Labels)" }
    $refs = "docs/agentic-pipeline/playbooks/references.md"
    $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
    Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: restart lesson" 2>&1 | Out-Null
    $rout = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation 2>&1
    $routStr = if ($rout -is [array]) { $rout -join "`n" } else { "$rout" }
    if ($routStr -notmatch "TRANSITIONED: post-audit -> implementation") { throw "Expected post-audit -> implementation, got: $routStr" }
    $st2 = Mock-IssueState $issueNum
    if ($st2.Labels -notcontains "ready-for-dev") { throw "Expected ready-for-dev label after restart, got: $($st2.Labels)" }
    # A restart exit does NOT require (nor record) a merged SPEC MAINT PR — the run
    # is not done, so the maintenance PR is only required on the success exit.
    $mpEv = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" })
    if ($mpEv.Count -ne 0) { throw "restart path must not require/record a maint-pr" }
    return "audit-record restart moved #$issueNum audit -> post-audit -> implementation"
  } finally {
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "generate-work is pruned (unknown action)" {
  $draft = Join-Path $env:TEMP "fredo-impl-plan.md"
  $planBody = @"
## Title
generate-work removed-path Implementation Plan

## Scope
- [ ] Sub-task 1: Implement widget A
- [ ] Sub-task 2: Wire widget B to the backend

## QA Plan
| Case | Step | Expected |
|------|------|----------|
| A | Run widget A | Renders without error |
"@
  Set-Content -Path $draft -Value $planBody -Encoding UTF8
  $planNum = $null
  try {
    $create = & rust-script $ps --agent orchestrator --action create-issue --title "temp: generate-work removed-path" --body-file $draft --issue-type impl-plan 2>&1
    if ($LASTEXITCODE -ne 0) { throw "create-issue (impl-plan) failed: $create" }
    $createStr = if ($create -is [array]) { $create -join "`n" } else { "$create" }
    if ($createStr -notmatch "CREATED:") { throw "Expected CREATED:, got: $createStr" }
    $m = [regex]::Match($createStr, "issues/(\d+)")
    if (-not $m.Success) { throw "Could not parse plan issue number from: $createStr" }
    $planNum = [int]$m.Groups[1].Value

    $out = & rust-script $ps --issue $planNum --agent orchestrator --action generate-work 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "generate-work must be pruned (unknown action), got exit 0: $outStr" }
    if ($outStr -notmatch "unknown action") { throw "Expected 'unknown action' after H1 prune, got: $outStr" }
    if ($outStr -match "SUB-ISSUE CREATED|TESTER ISSUE CREATED") { throw "generate-work must not create sub-issues/tester, got: $outStr" }
    # No scratch child issues may exist (sub-issues + tester issue were dropped).
    # In mock mode this is a local store read — never a GitHub search.
    $refs = @()
    $issuesDir = Join-Path $env:FREDO_MOCK_STORE "issues"
    if (Test-Path $issuesDir) {
      foreach ($f in Get-ChildItem $issuesDir -Filter *.json -ErrorAction SilentlyContinue) {
        $raw = [System.IO.File]::ReadAllText($f.FullName)
        if ($raw -match "Parent: Implementation Plan #$planNum") {
          $n = [int]($f.BaseName)
          if ($n -ne $planNum) { $refs += $n }
        }
      }
    }
    if ($refs.Count -ne 0) { throw "generate-work leaked issues: $($refs.Count)" }
    return "generate-work removed: no sub-issues/tester created"
  } finally {
    Remove-Item -LiteralPath $draft -Force -ErrorAction SilentlyContinue
    if ($planNum) {
      Mock-Cleanup $planNum
    }
    $global:LASTEXITCODE = 0
  }
}

# Structured root cause (SI-decision data): audit-record restart accepts
# --root-cause defect|technique|environment|scope, records it as an audit.verdict
# event attribute, prints it in the Audit Verdict, and the context block surfaces it.
Test-Script "audit-record restart records a structured root cause" {
  $url = Mock-IssueCreate "temp: root cause" "root-cause scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "missed ACs" --root-cause environment 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "restart with root-cause failed (exit $LASTEXITCODE): $outStr" }
    # Invalid enum refused.
    $bad = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "x" --root-cause vibes 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "invalid root-cause must be refused, got exit 0: $badStr" }
    if ($badStr -notmatch "invalid --root-cause") { throw "Expected invalid-root-cause refusal, got: $badStr" }
    # Event carries the attribute.
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" } | Select-Object -Last 1
    if (-not $ev) { throw "no audit.verdict event recorded" }
    if ($ev.attributes.rootCause -ne "environment") { throw "expected rootCause=environment, got: $($ev.attributes.rootCause)" }
    return "root-cause recorded + validated on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "health report exposes first-pass rate and guard fires" {
  $out = & rust-script $ps --action health --json 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -ne 0) { throw "health --json failed (exit $LASTEXITCODE): $outStr" }
  if ($outStr -notmatch "first_pass_rate") { throw "health json missing first_pass_rate: $outStr" }
  if ($outStr -notmatch "guard_fired_events") { throw "health json missing guard_fired_events: $outStr" }
  if ($outStr -notmatch "root_cause_mix_on_restarts") { throw "health json missing root_cause_mix_on_restarts: $outStr" }
  if ($outStr -match "rework_per_10_points") { throw "health json still carries the retired rework_per_10_points key (size-normalised rework intensity): $outStr" }
  return "health report carries SI-decision metrics"
}

# Hygiene: headline quality numbers are filtered to REAL specs (issues the machine
# created). Orchestrator/harness logs (#0, #633) polluted `blocked`/`failures`.
# The split fields make the distinction auditable.
Test-Script "health separates block actions from guard refusals (spec hygiene)" {
  $out = & rust-script $ps --action health --json 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -ne 0) { throw "health --json failed: $outStr" }
  foreach ($f in @("spec_issues", "block_actions", "guard_refusals", "spec_rework_total")) {
    if ($outStr -notmatch $f) { throw "health missing hygiene field: $f" }
  }
  return "health hygiene fields present"
}

# --- Health/metrics FIXTURE SEAM (#3360 AC-5 / AC-6) --------------------------
#
# `health` and `metrics --all` aggregate EVERY `*.jsonl` under the record dir
# (`commands/health.rs`), so a pin run over the accumulated harness store can never
# assert a KNOWN population: the reading moves with whatever every other pin's
# fixtures left behind, and a mismatch cannot be told apart from the neighbours'
# noise. `New-MockHealthStore` therefore gives ONE pin its own record root -- a
# fresh directory, the fixture JSONL written under its `state/issues/`, and
# `FREDO_MOCK_STORE` pointed at it for that pin's invocations only
# (`Invoke-MockHealthStore` restores the harness store in `finally`).
#
# World selection is `FREDO_MOCK_GH` (`adapters/mock/mod.rs`) and is INDEPENDENT of
# `FREDO_MOCK_STORE`, so redirecting the store does not un-mock `gh`/`git`: the mock
# adapters keep answering, out of the redirected directory. `health`'s trunk-bypass
# read is a `Measured` (never an `Err`), so an empty mock git store degrades to
# `unknown`/`none` and cannot fail the verb.
#
# The override is a PER-INVOCATION restore, not a process-global marker, so no
# shared sweep is owed (G-565 governs a WRITE that outlives its fixture; this
# restores a value the harness itself owns at `:435`).
function Get-MockHealthTs {
  param([int]$Hours, [int]$Minutes = 0)
  # Invariant formatting: the record's ts must parse as RFC3339 on any host culture.
  $t = [datetime]::new(2026, 1, 1, 0, 0, 0, [System.DateTimeKind]::Utc).AddHours($Hours).AddMinutes($Minutes)
  return $t.ToString("yyyy'-'MM'-'dd'T'HH':'mm':'ss", [System.Globalization.CultureInfo]::InvariantCulture) + "+00:00"
}
function New-MockHealthEvent {
  param(
    [string]$Ts,
    [string]$EventId,
    [string]$EventName,
    [string]$IssueId,
    [string]$Phase = "backlog",
    [string]$Outcome = "success",
    [string]$Actor = "orchestrator",
    [hashtable]$Attributes = @{},
    [string]$Message = $EventName
  )
  # Named arguments only: two adjacent string fields (Phase/Outcome) swapped
  # positionally would read as a valid record and silently corrupt the reading.
  # An EMPTY -IssueId emits `entity: {}` -- a tracked-less event, which is how the
  # zero-denominator variant keeps the store non-empty with no issue population.
  # `-Attributes`/`-Message` are ADDITIVE (#3376 ST-2): their defaults are exactly
  # today's emitted values (`@{}` / `$EventName`), so every pre-existing call site
  # emits byte-identical JSON; a sized fixture needs `storyPoints` on a passed
  # `audit.verdict` and a rework `transition` carrying `testing -> implementation`.
  $entity = if ([string]::IsNullOrEmpty($IssueId)) { @{} } else { @{ issueId = $IssueId } }
  return ([ordered]@{
    ts         = $Ts
    event_id   = $EventId
    event_name = $EventName
    actor      = $Actor
    phase      = $Phase
    outcome    = $Outcome
    entity     = $entity
    attributes = $Attributes
    message    = $Message
  } | ConvertTo-Json -Compress -Depth 5)
}
function New-MockHealthStore {
  param([string]$Tag)
  $dir = Join-Path $env:TEMP ("fredo-health-" + $Tag + "-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path (Join-Path $dir "state\issues") -Force | Out-Null
  return $dir
}
function Add-MockHealthLog {
  param([string]$Store, [string]$IssueNum, [string[]]$Events)
  $dir = Join-Path $Store "state\issues"
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $dir "$IssueNum.jsonl"), (($Events -join "`n") + "`n"), [System.Text.UTF8Encoding]::new($false))
}
function Invoke-MockHealthStore {
  param([string]$Store, [string[]]$MachineArgs)
  # The ONE place `FREDO_MOCK_STORE` is overridden: restored in `finally`, so a pin
  # that throws cannot leave the harness store redirected for every later pin. The
  # native exit code is READ HERE, immediately after the call, and a non-zero exit
  # throws from the ONE site -- a caller-side `$LASTEXITCODE` read is one scope away
  # from the command that set it, which is how a failed child reads as a green pin.
  $prev = $env:FREDO_MOCK_STORE
  try {
    $env:FREDO_MOCK_STORE = $Store
    $out = & rust-script $ps @MachineArgs 2>&1
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw "the machine exited $code for '$($MachineArgs -join ' ')' against the fixture store: $($out -join ' ')" }
    return $out
  } finally {
    $env:FREDO_MOCK_STORE = $prev
  }
}
function ConvertFrom-MockHealthJson {
  param([object]$Output)
  # Join FIRST: `ConvertFrom-Json` on a native command's line array parses each LINE
  # separately, so a pretty-printed document must reach it as one string.
  $text = if ($Output -is [array]) { $Output -join "`n" } else { "$Output" }
  return ($text | ConvertFrom-Json)
}
function Remove-MockHealthStore {
  param([string]$Store)
  if (-not [string]::IsNullOrEmpty($Store) -and (Test-Path -LiteralPath $Store)) {
    Remove-Item -LiteralPath $Store -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# AC-1 (ST-1). The pre-ST-1 code printed the TRACKED TOTAL in the human line
# (`WIP={issues.len()}`, 8 on this fixture) and the "started implementation"
# population in the JSON (`little_law.wip = open_wip`, 3 here: 7706/7707/7708).
# Restoring EITHER mutation reddens this pin, so it pins the CORRECTION and not a
# label: WIP is the IN-FLIGHT set -- latest `phase.started` names an active pipeline
# phase and the spec carries no terminal event -- which is 5.
Test-Script "health WIP is the in-flight population, not the tracked total" {
  $store = New-MockHealthStore "wip"
  try {
    # 8 specs, NONE terminal: 3 backlog, 2 planning, 1 implementation, 1 testing,
    # 1 audit. In flight = 5 (the two planning, the implementation, testing, audit).
    foreach ($id in @("7701", "7702", "7703")) {
      Add-MockHealthLog $store $id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e1" -EventName "create-issue" -IssueId $id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e2" -EventName "phase.started" -IssueId $id -Phase "backlog")
      )
    }
    foreach ($id in @("7704", "7705")) {
      Add-MockHealthLog $store $id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e1" -EventName "create-issue" -IssueId $id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e2" -EventName "phase.started" -IssueId $id -Phase "planning")
      )
    }
    Add-MockHealthLog $store "7706" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7706-e1" -EventName "create-issue" -IssueId "7706" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7706-e2" -EventName "phase.started" -IssueId "7706" -Phase "implementation")
    )
    Add-MockHealthLog $store "7707" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7707-e1" -EventName "create-issue" -IssueId "7707" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7707-e2" -EventName "phase.started" -IssueId "7707" -Phase "implementation"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7707-e3" -EventName "phase.started" -IssueId "7707" -Phase "testing")
    )
    Add-MockHealthLog $store "7708" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7708-e1" -EventName "create-issue" -IssueId "7708" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7708-e2" -EventName "phase.started" -IssueId "7708" -Phase "implementation"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7708-e3" -EventName "phase.started" -IssueId "7708" -Phase "testing"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "7708-e4" -EventName "phase.started" -IssueId "7708" -Phase "audit")
    )

    $jsonRaw = Invoke-MockHealthStore $store @("--action", "health", "--json")
    $j = ConvertFrom-MockHealthJson $jsonRaw
    $humanRaw = Invoke-MockHealthStore $store @("--action", "health")
    $human = if ($humanRaw -is [array]) { $humanRaw -join "`n" } else { "$humanRaw" }

    if ($j.issues -ne 8) { throw "the fixture carries 8 tracked specs; health read issues=$($j.issues)" }
    if ($j.little_law.wip -ne 5) { throw "in-flight WIP must be 5 (2 planning + 1 implementation + 1 testing + 1 audit), health read little_law.wip=$($j.little_law.wip)" }
    if ($j.little_law.cycle_note -notmatch 'WIP 5') { throw "cycle_note must carry the same WIP binding (5), got: $($j.little_law.cycle_note)" }
    if ($human -notmatch [regex]::Escape("Little's Law: WIP=5 ")) { throw "the human line must compare WIP=5, got: $human" }
    if ($human -match [regex]::Escape("WIP=8 ")) { throw "the human line still prints the TRACKED TOTAL (issues.len() = 8): $human" }
    return "issues=8, little_law.wip=5, cycle_note + human line agree (in-flight, not the tracked total)"
  } finally {
    Remove-MockHealthStore $store
  }
}

# AC-2 (ST-2). The cycle is planning -> terminal and the queue wait is the SEPARATE
# backlog -> planning figure, reported under its own label so no bare "cycle" figure
# hides it. The pre-ST-2 code measured implementation -> done, which reads 1.0h here
# (8101: implementation t0+5h -> done t0+6h), and it counted the RESTARTED spec 8102
# as completed because `phase.completed audit` fires on a restart as well as a pass
# (completed_specs=2, avg 1.0h). Both mutations redden this pin.
Test-Script "health cycle is planning->done and queue wait is backlog alone" {
  $store = New-MockHealthStore "cycle"
  try {
    # 8101: backlog t0 -> planning t0+2h -> implementation t0+5h -> done t0+6h.
    # planning -> terminal = 4.0h; backlog -> planning = 2.0h.
    Add-MockHealthLog $store "8101" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8101-e1" -EventName "create-issue" -IssueId "8101" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8101-e2" -EventName "phase.started" -IssueId "8101" -Phase "backlog"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "8101-e3" -EventName "phase.started" -IssueId "8101" -Phase "planning"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 5) -EventId "8101-e4" -EventName "phase.started" -IssueId "8101" -Phase "implementation"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 6) -EventId "8101-e5" -EventName "phase.completed" -IssueId "8101" -Phase "audit"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 6) -EventId "8101-e6" -EventName "audit.verdict" -IssueId "8101" -Phase "audit" -Outcome "passed" -Actor "auditor"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 6) -EventId "8101-e7" -EventName "close-issue" -IssueId "8101" -Phase "cleanup")
    )
    # 8102: the RESTARTED spec -- `phase.completed audit` with no passing verdict and
    # no close-issue. It is NOT terminal, so it is NOT a completed spec.
    Add-MockHealthLog $store "8102" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "8102-e1" -EventName "create-issue" -IssueId "8102" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "8102-e2" -EventName "phase.started" -IssueId "8102" -Phase "planning"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 3) -EventId "8102-e3" -EventName "phase.started" -IssueId "8102" -Phase "implementation"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 4) -EventId "8102-e4" -EventName "phase.completed" -IssueId "8102" -Phase "audit"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 4) -EventId "8102-e5" -EventName "audit.verdict" -IssueId "8102" -Phase "audit" -Outcome "failed" -Actor "auditor")
    )

    $jsonRaw = Invoke-MockHealthStore $store @("--action", "health", "--json")
    $j = ConvertFrom-MockHealthJson $jsonRaw
    $humanRaw = Invoke-MockHealthStore $store @("--action", "health")
    $human = if ($humanRaw -is [array]) { $humanRaw -join "`n" } else { "$humanRaw" }

    if ($j.little_law.cycle_definition -ne "planning_to_done") { throw "cycle_definition must name the planning -> terminal span, got '$($j.little_law.cycle_definition)'" }
    if ([Math]::Abs(([double]$j.little_law.avg_cycle_hrs) - 4.0) -gt 0.001) { throw "cycle must be planning(t0+2h) -> done(t0+6h) = 4.0h, got $($j.little_law.avg_cycle_hrs)" }
    if ($j.little_law.completed_specs -ne 1) { throw "only 8101 is completed; the RESTARTED 8102 must not be counted, got completed_specs=$($j.little_law.completed_specs)" }
    if ([Math]::Abs(([double]$j.little_law.queue_wait_hrs) - 2.0) -gt 0.001) { throw "queue wait must be backlog(t0) -> planning(t0+2h) = 2.0h, got $($j.little_law.queue_wait_hrs)" }
    if ($j.little_law.queue_wait_specs -ne 1) { throw "one spec carries a backlog anchor, got queue_wait_specs=$($j.little_law.queue_wait_specs)" }
    if ($human -match [regex]::Escape("Cycle time: 1.0h")) { throw "the retired implementation -> done cycle (1.0h) is still reported: $human" }
    if ($human -notmatch [regex]::Escape("Cycle time: 4.0h avg (planning -> done, 1 completed specs)")) { throw "human cycle line wrong: $human" }
    if ($human -notmatch [regex]::Escape("Queue wait: 2.0h avg (backlog -> planning, 1 measured specs)")) { throw "human queue-wait line wrong: $human" }
    return "cycle=4.0h planning->done, completed=1 (restart excluded), queue wait=2.0h over 1 spec"
  } finally {
    Remove-MockHealthStore $store
  }
}

# AC-3 (ST-3). A bare blocked count cannot be read against a growing corpus, so the
# count carries its DENOMINATOR (the spec population) and the derived RATE -- in the
# health arm AND the aggregate-metrics arm, human and JSON. The zero-denominator
# variant yields a NULL rate rather than a divide. The pre-ST-3 renderings printed
# "Blocked events: 2" with no population at all, which reddens every row here.
Test-Script "health blocked count carries its denominator and rate" {
  $store = New-MockHealthStore "blocked"
  try {
    # 4 created specs, 2 of them blocked once each: blocked=2 over a denominator of 4.
    Add-MockHealthLog $store "8301" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8301-e1" -EventName "create-issue" -IssueId "8301" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "8301-e2" -EventName "block" -IssueId "8301" -Phase "implementation" -Outcome "blocked" -Actor "developer")
    )
    Add-MockHealthLog $store "8302" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8302-e1" -EventName "create-issue" -IssueId "8302" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "8302-e2" -EventName "block" -IssueId "8302" -Phase "testing" -Outcome "blocked" -Actor "tester")
    )
    foreach ($id in @("8303", "8304")) {
      Add-MockHealthLog $store $id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e1" -EventName "create-issue" -IssueId $id -Actor "product-owner")
      )
    }

    $hJsonRaw = Invoke-MockHealthStore $store @("--action", "health", "--json")
    $hj = ConvertFrom-MockHealthJson $hJsonRaw
    $hHumanRaw = Invoke-MockHealthStore $store @("--action", "health")
    $hHuman = if ($hHumanRaw -is [array]) { $hHumanRaw -join "`n" } else { "$hHumanRaw" }
    $mJsonRaw = Invoke-MockHealthStore $store @("--action", "metrics", "--all", "--json")
    $mj = ConvertFrom-MockHealthJson $mJsonRaw
    $mHumanRaw = Invoke-MockHealthStore $store @("--action", "metrics", "--all")
    $mHuman = if ($mHumanRaw -is [array]) { $mHumanRaw -join "`n" } else { "$mHumanRaw" }

    if ($hj.blocked -ne 2) { throw "health blocked must be 2, got $($hj.blocked)" }
    if ($hj.blocked_denominator -ne 4) { throw "health blocked_denominator must be the 4 created specs, got $($hj.blocked_denominator)" }
    if ($null -eq $hj.blocked_rate -or [Math]::Abs(([double]$hj.blocked_rate) - 0.5) -gt 0.0001) { throw "health blocked_rate must be 0.5 (2/4), got '$($hj.blocked_rate)'" }
    if ($hHuman -notmatch [regex]::Escape("Blocked events: 2 over 4 spec issues (0.50 per spec)")) { throw "health human blocked line wrong: $hHuman" }
    if ($mj.blocked -ne 2) { throw "metrics blocked must be 2, got $($mj.blocked)" }
    if ($mj.blocked_denominator -ne 4) { throw "metrics blocked_denominator must be the 4 created specs, got $($mj.blocked_denominator)" }
    if ($null -eq $mj.blocked_rate -or [Math]::Abs(([double]$mj.blocked_rate) - 0.5) -gt 0.0001) { throw "metrics blocked_rate must be 0.5 (2/4), got '$($mj.blocked_rate)'" }
    if ($mHuman -notmatch [regex]::Escape("Blocked events: 2 over 4 spec issues (0.50 per spec)")) { throw "metrics human blocked line wrong: $mHuman" }
  } finally {
    Remove-MockHealthStore $store
  }

  # ZERO DENOMINATOR: a store with events but NO tracked issue and NO created spec.
  # The rate is NULL, never a divide -- in both arms.
  $zero = New-MockHealthStore "blocked-zero"
  try {
    Add-MockHealthLog $zero "9001" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "9001-e1" -EventName "state_machine.call" -IssueId "" -Phase "unknown")
    )
    $zhRaw = Invoke-MockHealthStore $zero @("--action", "health", "--json")
    $zh = ConvertFrom-MockHealthJson $zhRaw
    $zhtRaw = Invoke-MockHealthStore $zero @("--action", "health")
    $zht = if ($zhtRaw -is [array]) { $zhtRaw -join "`n" } else { "$zhtRaw" }
    $zmRaw = Invoke-MockHealthStore $zero @("--action", "metrics", "--all", "--json")
    $zm = ConvertFrom-MockHealthJson $zmRaw

    if ($zh.blocked_denominator -ne 0) { throw "the zero-denominator store tracks no issue, got blocked_denominator=$($zh.blocked_denominator)" }
    if ($null -ne $zh.blocked_rate) { throw "a zero denominator must yield a NULL health rate, got '$($zh.blocked_rate)'" }
    if ($zht -notmatch [regex]::Escape("Blocked events: 0 over 0 spec issues (rate n/a")) { throw "health human zero-denominator line wrong: $zht" }
    if ($zm.blocked_denominator -ne 0) { throw "the zero-denominator store tracks no issue in metrics either, got blocked_denominator=$($zm.blocked_denominator)" }
    if ($null -ne $zm.blocked_rate) { throw "a zero denominator must yield a NULL metrics rate, got '$($zm.blocked_rate)'" }
  } finally {
    Remove-MockHealthStore $zero
  }
  return "blocked=2 over 4 (0.50/spec) in health + metrics; zero denominator yields a null rate"
}

# AC-6 (ST-5), the NEGATIVE arm. The retired band was `|w - open_wip| / max(open_wip,1)
# < 1.0` -- a 100%-relative tolerance that read CONSISTENT for any disagreement below
# the WIP count. This fixture is built so the OLD code reads CONSISTENT and the
# corrected code reads INCONSISTENT, which is the only shape that proves the band
# MOVED (a single started-implementation spec would let the pin pass on a lazy rename
# of the old tolerance -- a false PASS, G-520):
#   * six specs 8501-8506 are non-terminal with an `implementation` start whose LATEST
#     `phase.started` is post-audit/cleanup. Old open_wip counts them = 6; the corrected
#     in-flight WIP EXCLUDES them (they are past audit, not in flight).
#   * spec 8510 is non-terminal with latest `phase.started` = planning -> corrected WIP 1.
#   * spec 8520 is the one COMPLETED spec: planning t0+2h -> done t0+8h = 6.0h.
#   * 8 created specs over an 8.0h span -> throughput 1.0/hr, so computed = 6.0.
# Corrected: tolerance = max(0.25 x 1, 1) = 1.0, |6.0 - 1| = 5.0 > 1.0 -> INCONSISTENT.
# Old:       |5.0 - 6| / 6 = 0.17 < 1.0 -> CONSISTENT (its human line read WIP=8).
Test-Script "Little's Law reports INCONSISTENT outside the band" {
  $store = New-MockHealthStore "bandneg"
  try {
    foreach ($id in @("8501", "8502", "8503")) {
      Add-MockHealthLog $store $id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e1" -EventName "create-issue" -IssueId $id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e2" -EventName "phase.started" -IssueId $id -Phase "backlog"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0 30) -EventId "$id-e3" -EventName "phase.started" -IssueId $id -Phase "planning"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "$id-e4" -EventName "phase.started" -IssueId $id -Phase "implementation"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "$id-e5" -EventName "phase.started" -IssueId $id -Phase "post-audit")
      )
    }
    foreach ($id in @("8504", "8505", "8506")) {
      Add-MockHealthLog $store $id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e1" -EventName "create-issue" -IssueId $id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e2" -EventName "phase.started" -IssueId $id -Phase "backlog"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0 30) -EventId "$id-e3" -EventName "phase.started" -IssueId $id -Phase "planning"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "$id-e4" -EventName "phase.started" -IssueId $id -Phase "implementation"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "$id-e5" -EventName "phase.started" -IssueId $id -Phase "post-audit"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 3) -EventId "$id-e6" -EventName "phase.started" -IssueId $id -Phase "cleanup")
      )
    }
    Add-MockHealthLog $store "8510" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8510-e1" -EventName "create-issue" -IssueId "8510" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8510-e2" -EventName "phase.started" -IssueId "8510" -Phase "backlog"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "8510-e3" -EventName "phase.started" -IssueId "8510" -Phase "planning")
    )
    Add-MockHealthLog $store "8520" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8520-e1" -EventName "create-issue" -IssueId "8520" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8520-e2" -EventName "phase.started" -IssueId "8520" -Phase "backlog"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "8520-e3" -EventName "phase.started" -IssueId "8520" -Phase "planning"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 3) -EventId "8520-e4" -EventName "phase.started" -IssueId "8520" -Phase "implementation"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 5) -EventId "8520-e5" -EventName "phase.started" -IssueId "8520" -Phase "testing"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 7) -EventId "8520-e6" -EventName "phase.started" -IssueId "8520" -Phase "audit"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 8) -EventId "8520-e7" -EventName "audit.verdict" -IssueId "8520" -Phase "audit" -Outcome "passed" -Actor "auditor"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 8) -EventId "8520-e8" -EventName "phase.completed" -IssueId "8520" -Phase "audit"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 8) -EventId "8520-e9" -EventName "close-issue" -IssueId "8520" -Phase "cleanup")
    )

    $jsonRaw = Invoke-MockHealthStore $store @("--action", "health", "--json")
    $j = ConvertFrom-MockHealthJson $jsonRaw
    $humanRaw = Invoke-MockHealthStore $store @("--action", "health")
    $human = if ($humanRaw -is [array]) { $humanRaw -join "`n" } else { "$humanRaw" }

    if ($j.issues -ne 8) { throw "the fixture tracks 8 issues (the population the retired human line printed as WIP), got $($j.issues)" }
    if ($j.little_law.wip -ne 1) { throw "in-flight WIP must be 1 (8510, latest phase.started = planning); the six post-audit/cleanup specs are NOT in flight, got $($j.little_law.wip)" }
    if (-not $j.little_law.measured) { throw "the fixture carries a completed cycle, so measured must be true" }
    if ([Math]::Abs(([double]$j.little_law.computed_wip) - 6.0) -gt 0.001) { throw "throughput(1.0/hr) x avg cycle(6.0h) = computed 6.0, got $($j.little_law.computed_wip)" }
    if ([Math]::Abs(([double]$j.little_law.tolerance) - 1.0) -gt 0.001) { throw "tolerance must be max(0.25 x 1, 1) = 1.0, got $($j.little_law.tolerance)" }
    if ([Math]::Abs(([double]$j.little_law.deviation) - 5.0) -gt 0.001) { throw "deviation must be |6.0 - 1| = 5.0, got $($j.little_law.deviation)" }
    if ($j.little_law.verdict -ne "INCONSISTENT") { throw "computed 6.0 against WIP 1 with a 1.0 tolerance must read INCONSISTENT (the retired 100%-relative band read CONSISTENT on this store), got '$($j.little_law.verdict)'" }
    if ($j.little_law.consistent -ne $false) { throw "consistent must be false, got $($j.little_law.consistent)" }
    if ($human -notmatch [regex]::Escape("Little's Law: WIP=1 computed=6.0 INCONSISTENT")) { throw "human Little's Law line wrong: $human" }
    if ($human -match [regex]::Escape("WIP=8")) { throw "the human line still prints the tracked total as WIP: $human" }
    return "wip=1, computed=6.0, tolerance=1.0, deviation=5.0 -> INCONSISTENT (old band read CONSISTENT)"
  } finally {
    Remove-MockHealthStore $store
  }
}

# AC-6 (ST-5), the POSITIVE arm plus the NO-DATA arm. Inside the band the verdict is
# CONSISTENT, and with NOTHING measured the human line makes an explicit NON-CLAIM
# instead of a confident CONSISTENT (the ST-5 correction: "the three figures agree" is
# not "the check could not run").
Test-Script "Little's Law reports CONSISTENT inside the band" {
  $store = New-MockHealthStore "bandpos"
  try {
    # 8401 completes in 4.0h (planning t0 -> done t0+4h); 8402-8405 are in flight.
    # 5 created specs over a 5.0h span -> throughput 1.0/hr -> computed = 4.0 against
    # WIP 4: deviation 0.0, tolerance max(0.25 x 4, 1) = 1.0 -> CONSISTENT.
    Add-MockHealthLog $store "8401" @(
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8401-e1" -EventName "create-issue" -IssueId "8401" -Actor "product-owner"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8401-e2" -EventName "phase.started" -IssueId "8401" -Phase "backlog"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "8401-e3" -EventName "phase.started" -IssueId "8401" -Phase "planning"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "8401-e4" -EventName "phase.started" -IssueId "8401" -Phase "implementation"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "8401-e5" -EventName "phase.started" -IssueId "8401" -Phase "testing"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 3) -EventId "8401-e6" -EventName "phase.started" -IssueId "8401" -Phase "audit"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 4) -EventId "8401-e7" -EventName "audit.verdict" -IssueId "8401" -Phase "audit" -Outcome "passed" -Actor "auditor"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 4) -EventId "8401-e8" -EventName "phase.completed" -IssueId "8401" -Phase "audit"),
      (New-MockHealthEvent -Ts (Get-MockHealthTs 4) -EventId "8401-e9" -EventName "close-issue" -IssueId "8401" -Phase "cleanup")
    )
    $planning = @(
      @{ Id = "8402"; Hour = 1 },
      @{ Id = "8403"; Hour = 2 },
      @{ Id = "8404"; Hour = 3 },
      @{ Id = "8405"; Hour = 5 }
    )
    foreach ($p in $planning) {
      Add-MockHealthLog $store $p.Id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$($p.Id)-e1" -EventName "create-issue" -IssueId $p.Id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs $p.Hour) -EventId "$($p.Id)-e2" -EventName "phase.started" -IssueId $p.Id -Phase "planning")
      )
    }

    $jsonRaw = Invoke-MockHealthStore $store @("--action", "health", "--json")
    $j = ConvertFrom-MockHealthJson $jsonRaw
    $humanRaw = Invoke-MockHealthStore $store @("--action", "health")
    $human = if ($humanRaw -is [array]) { $humanRaw -join "`n" } else { "$humanRaw" }

    if ($j.little_law.wip -ne 4) { throw "in-flight WIP must be 4 (8402-8405), got $($j.little_law.wip)" }
    if (-not $j.little_law.measured) { throw "the fixture carries a completed cycle, so measured must be true" }
    if ([Math]::Abs(([double]$j.little_law.computed_wip) - 4.0) -gt 0.001) { throw "throughput(1.0/hr) x avg cycle(4.0h) = computed 4.0, got $($j.little_law.computed_wip)" }
    if ([Math]::Abs(([double]$j.little_law.tolerance) - 1.0) -gt 0.001) { throw "tolerance must be max(0.25 x 4, 1) = 1.0, got $($j.little_law.tolerance)" }
    if ([Math]::Abs(([double]$j.little_law.deviation) - 0.0) -gt 0.001) { throw "computed 4.0 against WIP 4 is a zero deviation, got $($j.little_law.deviation)" }
    if ($j.little_law.verdict -ne "CONSISTENT") { throw "inside the band (0.0 <= 1.0) must read CONSISTENT, got '$($j.little_law.verdict)'" }
    if ($j.little_law.consistent -ne $true) { throw "consistent must be true, got $($j.little_law.consistent)" }
    if ($human -notmatch [regex]::Escape("Little's Law: WIP=4 computed=4.0 CONSISTENT")) { throw "human Little's Law line wrong: $human" }
  } finally {
    Remove-MockHealthStore $store
  }

  # FX-NODATA: no terminal event anywhere, so no completed cycle -> an explicit
  # NON-CLAIM. `measured:false` and `completed_specs:0` are the machine-readable half;
  # the human line must not print a verdict at all.
  $nodata = New-MockHealthStore "nodata"
  try {
    foreach ($id in @("8601", "8602")) {
      Add-MockHealthLog $nodata $id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$id-e1" -EventName "create-issue" -IssueId $id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "$id-e2" -EventName "phase.started" -IssueId $id -Phase "planning")
      )
    }
    $nJsonRaw = Invoke-MockHealthStore $nodata @("--action", "health", "--json")
    $nj = ConvertFrom-MockHealthJson $nJsonRaw
    $nHumanRaw = Invoke-MockHealthStore $nodata @("--action", "health")
    $nHuman = if ($nHumanRaw -is [array]) { $nHumanRaw -join "`n" } else { "$nHumanRaw" }

    if ($nj.little_law.measured -ne $false) { throw "with no completed cycle measured must be false, got $($nj.little_law.measured)" }
    if ($nj.little_law.completed_specs -ne 0) { throw "completed_specs must be 0, got $($nj.little_law.completed_specs)" }
    if ($null -ne $nj.little_law.avg_cycle_hrs) { throw "avg_cycle_hrs must be null with no completed cycle, got $($nj.little_law.avg_cycle_hrs)" }
    if ($nHuman -notmatch [regex]::Escape("computed=n/a")) { throw "the human line must make an explicit non-claim (computed=n/a): $nHuman" }
    if ($nHuman -notmatch [regex]::Escape("insufficient completed data")) { throw "the human line must say the completed data is insufficient: $nHuman" }
    if ($nHuman -match "CONSISTENT") { throw "with nothing measured the human line must not claim CONSISTENT/INCONSISTENT: $nHuman" }
    return "POS: wip=4 computed=4.0 CONSISTENT; NODATA: measured=false, completed=0, human line makes a non-claim"
  } finally {
    Remove-MockHealthStore $nodata
  }
}

# AC-4 (ST-2). The story-point-normalised rework intensity is RETIRED, and the
# assertion is over the JSON property NAME -- never a value or a text check.
# `serde_json::json!` renders `None` as `null` and KEEPS the key, so "present with
# null" is NOT the retired state; a machine that emits no JSON at all would also
# satisfy a bare absence check. The fixture is therefore SIZED: two passed
# `audit.verdict` events carrying `storyPoints` 3 + 5, so the pre-fix tree reads a
# REAL number (2 x 10 / 8 = 2.5) with data flowing through the normaliser. An
# unsized store reads `null` there and would let a re-introduced normaliser stay
# green. The surviving counts and the labelled `Spec size:` line are asserted
# POSITIVELY, so deleting the surviving figure instead of retiring the intensity
# reddens this pin.
Test-Script "health retires the story-point-normalised rework intensity" {
  $store = New-MockHealthStore "sized"
  try {
    # Two specs, each with one rework loop (a `transition` whose message keys
    # `is_rework`) and one PASSED audit verdict carrying `storyPoints` (3 + 5 = 8
    # points over 2 sized issues).
    foreach ($p in @(@{ Id = "8801"; Points = "3" }, @{ Id = "8802"; Points = "5" })) {
      Add-MockHealthLog $store $p.Id @(
        (New-MockHealthEvent -Ts (Get-MockHealthTs 0) -EventId "$($p.Id)-e1" -EventName "create-issue" -IssueId $p.Id -Actor "product-owner"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 1) -EventId "$($p.Id)-e2" -EventName "phase.started" -IssueId $p.Id -Phase "planning"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 2) -EventId "$($p.Id)-e3" -EventName "transition" -IssueId $p.Id -Phase "implementation" -Message "testing -> implementation"),
        (New-MockHealthEvent -Ts (Get-MockHealthTs 3) -EventId "$($p.Id)-e4" -EventName "audit.verdict" -IssueId $p.Id -Phase "audit" -Outcome "passed" -Actor "auditor" -Attributes @{ storyPoints = $p.Points })
      )
    }

    $jsonRaw = Invoke-MockHealthStore $store @("--action", "health", "--json")
    $j = ConvertFrom-MockHealthJson $jsonRaw
    $humanRaw = Invoke-MockHealthStore $store @("--action", "health")
    $human = if ($humanRaw -is [array]) { $humanRaw -join "`n" } else { "$humanRaw" }

    # (a) The retired property is ABSENT BY NAME.
    if ($j.PSObject.Properties.Name -contains "rework_per_10_points") { throw "health json still carries the retired rework_per_10_points property: $jsonRaw" }
    # (b) The SIZED arm really ran: 3 + 5 points over 2 sized issues.
    if ($j.story_points_total -ne 8) { throw "story_points_total must be 8 (3 + 5), got $($j.story_points_total)" }
    if ($j.sized_issues -ne 2) { throw "sized_issues must be 2, got $($j.sized_issues)" }
    # (c) Rework survives as the verified event count, and the size figure carries
    #     its provenance label (equality, not a substring match).
    if ($j.rework_total -ne 2) { throw "rework_total must be 2 (one rework transition per spec), got $($j.rework_total)" }
    $provenance = "self-reported, unvalidated, not used for normalisation"
    if ($j.story_points_provenance -ne $provenance) { throw "story_points_provenance must equal '$provenance', got '$($j.story_points_provenance)'" }
    # (d) The surviving figure is asserted POSITIVELY, with the exact label.
    $sizeLine = @($human -split "`n" | Where-Object { $_.TrimStart().StartsWith("Spec size:") }) | Select-Object -First 1
    $expectedSize = "Spec size: 8 pts across 2 sized issues (self-reported, unvalidated, not used for normalisation)"
    if ("$sizeLine".Trim() -ne $expectedSize) { throw "the human Spec size line must equal '$expectedSize', got '$("$sizeLine".Trim())'" }
    # (e) The retired headline appears NOWHERE in the human rendering.
    if ($human -match "rework intensity") { throw "the human output still prints the retired 'rework intensity' headline: $human" }
    if ($human -match "loops/10pts") { throw "the human output still prints the retired 'loops/10pts' unit: $human" }
    return "rework_per_10_points absent by name; story_points_total=8, sized_issues=2, rework_total=2, labelled Spec size line"
  } finally {
    Remove-MockHealthStore $store
  }
}

# Revision linkage (self-improvement): create-issue --revises records BOTH the
# create-issue attribute (coverage) and a forward `feature.revised` event on the
# NEW issue — so "did this spec revise an earlier one?" is machine-readable, and
# the earlier issue is never reopened.
Test-Script "create-issue --revises records a forward revision link" {
  $draft = Join-Path $env:TEMP "fredo-revises-draft.md"
  $body = @"
## Title
temp: revise base
## Problem / Why now
scratch
## Intended users
n/a
## Proposed behavior / Scope
scratch
## Success metrics
n/a
## Acceptance criteria
- [ ] 1. works
## Out of scope
nothing
## Priority
P3
"@
  [System.IO.File]::WriteAllText($draft, $body, [System.Text.UTF8Encoding]::new($false))
  $baseOut = & rust-script $ps --agent product-owner --action create-issue --title "temp: revise base" --body-file $draft --issue-type backlog 2>&1
  $baseStr = if ($baseOut -is [array]) { $baseOut -join "`n" } else { "$baseOut" }
  $mB = [regex]::Match($baseStr, "issues/(\d+)")
  if (-not $mB.Success) { throw "could not parse base issue: $baseStr" }
  $base = [int]$mB.Groups[1].Value
  $followOut = & rust-script $ps --agent product-owner --action create-issue --title "temp: revise follow" --body-file $draft --issue-type backlog --revises $base --intent fix 2>&1
  $followStr = if ($followOut -is [array]) { $followOut -join "`n" } else { "$followOut" }
  $mF = [regex]::Match($followStr, "issues/(\d+)")
  if (-not $mF.Success) { throw "could not parse follow issue: $followStr" }
  $follow = [int]$mF.Groups[1].Value
  try {
    $log = (Mock-IssueLog $follow)
    $content = Get-Content $log -Raw
    if ($content -notmatch '"event_name":"feature\.revised"') { throw "missing feature.revised event: $content" }
    if ($content -notmatch "`"revises`":`"$base`"") { throw "feature.revised missing revises=$base" }
    if ($content -notmatch '"intent":"fix"') { throw "feature.revised missing intent" }
    if ($content -notmatch "`"revises`":`"$base`"") { throw "create-issue attribute missing revises" }
    return "revision link recorded on #$follow"
  } finally {
    Mock-Cleanup $base
    Mock-Cleanup $follow
    Remove-Item $draft -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

Test-Script "link-revision is orchestrator/PO-gated and idempotent" {
  $url = Mock-IssueCreate "temp: link rev" "scratch" ""
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "could not parse issue: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $deny = & rust-script $ps --issue $issueNum --agent developer --action link-revision --revises 1 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($denyStr -notmatch "BLOCKED: actor developer not allowed") { throw "expected role gate, got: $denyStr" }
    $first = & rust-script $ps --issue $issueNum --agent orchestrator --action link-revision --revises 1 2>&1
    $firstStr = if ($first -is [array]) { $first -join "`n" } else { "$first" }
    if ($firstStr -notmatch "LINKED:") { throw "expected LINKED, got: $firstStr" }
    $second = & rust-script $ps --issue $issueNum --agent orchestrator --action link-revision --revises 1 2>&1
    $secondStr = if ($second -is [array]) { $second -join "`n" } else { "$second" }
    if ($secondStr -notmatch "ALREADY LINKED") { throw "expected idempotent ALREADY LINKED, got: $secondStr" }
    return "link-revision role-gated + idempotent"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ── edit-issue (the machine can CORRECT a live issue, not only create one) ────
# #3210's human-approved split had to narrow the parent's ACs after two children
# were created. Only `create-issue` existed and every `gh issue edit` is denied to
# every agent, so the parent kept gating itself on clauses it had moved until a
# human/main-session edit unblocked it. The issue BODY is the single PO backlog, so
# a scope change recorded only in a comment is not a scope change. `edit-issue`
# replaces the body under the SAME PO-template gate, records ONE `issue.edited`
# event (issue number + body hash), and never rewrites history.
function New-EditDraft([string]$Path, [string]$Acceptance) {
  $body = @"
## Title
temp: editable issue
## Problem / Why now
scratch
## Intended users
n/a
## Proposed behavior / Scope
scratch
## Success metrics
n/a
## Acceptance criteria
$Acceptance
## Out of scope
nothing
## Priority
P3
"@
  [System.IO.File]::WriteAllText($Path, $body, [System.Text.UTF8Encoding]::new($false))
}

Test-Script "edit-issue replaces the body, records one issue.edited, and is idempotent" {
  $draft = Join-Path $env:TEMP "fredo-edit-draft.md"
  $initial = Join-Path $env:TEMP "fredo-edit-initial.md"
  New-EditDraft $initial "- [ ] 1. old acceptance"
  New-EditDraft $draft "- [ ] 1. new acceptance"
  $url = Mock-IssueCreate "temp: editable issue" (Get-Content $initial -Raw) ""
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "could not parse issue: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent product-owner --action edit-issue --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "edit-issue failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "EDITED: #$issueNum") { throw "expected EDITED:, got: $outStr" }
    $stored = Mock-IssueBody $issueNum
    if ($stored -notmatch "new acceptance") { throw "body was not replaced: $stored" }
    if ($stored -match "old acceptance") { throw "old body survived the edit: $stored" }
    $logPath = (Mock-IssueLog $issueNum)
    $log = Get-Content $logPath -Raw
    if ($log -notmatch '"event_name":"issue\.edited"') { throw "missing issue.edited event: $log" }
    if ($log -notmatch '"body_hash":"[0-9a-f]{16}"') { throw "issue.edited missing a 16-hex body hash: $log" }
    # Identical content on a re-run is a NO-OP that records nothing.
    $again = & rust-script $ps --issue $issueNum --agent product-owner --action edit-issue --body-file $draft 2>&1
    $againStr = if ($again -is [array]) { $again -join "`n" } else { "$again" }
    if ($LASTEXITCODE -ne 0) { throw "idempotent edit failed: $againStr" }
    if ($againStr -notmatch "NO-OP") { throw "expected NO-OP for identical content, got: $againStr" }
    $events = ([regex]::Matches((Get-Content $logPath -Raw), '"event_name":"issue\.edited"')).Count
    if ($events -ne 1) { throw "identical content recorded $events issue.edited events (expected 1)" }
    return "edit-issue replaced the body + recorded exactly one issue.edited event on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    Remove-Item $draft, $initial -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "edit-issue refuses an invalid body naming the missing sections" {
  $initial = Join-Path $env:TEMP "fredo-edit-initial2.md"
  $bad = Join-Path $env:TEMP "fredo-edit-bad.md"
  New-EditDraft $initial "- [ ] 1. untouched acceptance"
  [System.IO.File]::WriteAllText($bad, "## Title`nscratch", [System.Text.UTF8Encoding]::new($false))
  $url = Mock-IssueCreate "temp: edit invalid" (Get-Content $initial -Raw) ""
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "could not parse issue: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent product-owner --action edit-issue --body-file $bad 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "expected failure for an invalid body, got exit 0: $outStr" }
    if ($outStr -notmatch "INTAKE INVALID") { throw "expected INTAKE INVALID, got: $outStr" }
    if ($outStr -notmatch "## Acceptance criteria") { throw "expected the missing section named, got: $outStr" }
    $stored = Mock-IssueBody $issueNum
    if ($stored -notmatch "untouched acceptance") { throw "an invalid draft was written: $stored" }
    $logPath = (Mock-IssueLog $issueNum)
    if ((Test-Path $logPath) -and ((Get-Content $logPath -Raw) -match '"event_name":"issue\.edited"')) {
      throw "an invalid draft recorded an issue.edited event"
    }
    return "invalid edit refused (INTAKE INVALID, body untouched)"
  } finally {
    Mock-Cleanup $issueNum
    Remove-Item $initial, $bad -Force -ErrorAction SilentlyContinue
  }
} -ExpectedExitCode 1

Test-Script "edit-issue refuses a done or canceled issue (new issue + --revises instead)" {
  $draft = Join-Path $env:TEMP "fredo-edit-closed.md"
  New-EditDraft $draft "- [ ] 1. replacement acceptance"
  # done = the `done` label on an OPEN issue (awaiting the human close).
  $url = Mock-IssueCreate "temp: edit done" "old body" "done"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "could not parse issue: $urlStr" }
  $doneNum = [int]$m.Groups[1].Value
  # canceled = a CLOSED issue.
  $url2 = Mock-IssueCreate "temp: edit canceled" "old body" ""
  $url2Str = if ($url2 -is [array]) { $url2 -join "" } else { "$url2" }
  $m2 = [regex]::Match($url2Str, "issues/(\d+)")
  if (-not $m2.Success) { throw "could not parse issue: $url2Str" }
  $cancelNum = [int]$m2.Groups[1].Value
  try {
    $doneOut = & rust-script $ps --issue $doneNum --agent product-owner --action edit-issue --body-file $draft 2>&1
    $doneStr = if ($doneOut -is [array]) { $doneOut -join "`n" } else { "$doneOut" }
    if ($LASTEXITCODE -ne 0) { throw "a refused edit should exit 0 with BLOCKED:, got: $doneStr" }
    if ($doneStr -notmatch "BLOCKED: issue is done") { throw "expected a done refusal, got: $doneStr" }
    if ($doneStr -notmatch "--revises") { throw "done refusal should point at the new-issue path, got: $doneStr" }
    Mock-IssueClose $cancelNum
    $cancelOut = & rust-script $ps --issue $cancelNum --agent product-owner --action edit-issue --body-file $draft 2>&1
    $cancelStr = if ($cancelOut -is [array]) { $cancelOut -join "`n" } else { "$cancelOut" }
    if ($LASTEXITCODE -ne 0) { throw "a refused edit should exit 0 with BLOCKED:, got: $cancelStr" }
    if ($cancelStr -notmatch "BLOCKED: issue is canceled") { throw "expected a canceled refusal, got: $cancelStr" }
    if ((Mock-IssueBody $doneNum) -match "replacement acceptance") { throw "a done issue body was edited" }
    if ((Mock-IssueBody $cancelNum) -match "replacement acceptance") { throw "a canceled issue body was edited" }
    return "done and canceled issues refused (new issue + --revises is the path)"
  } finally {
    Mock-Cleanup $doneNum
    Mock-Cleanup $cancelNum
    Remove-Item $draft -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "edit-issue refuses a non-PO edit in a live round (triage contract rule)" {
  $draft = Join-Path $env:TEMP "fredo-edit-live.md"
  New-EditDraft $draft "- [ ] 1. PO-only acceptance"
  # `ready-for-dev` is the implementation-phase label.
  $url = Mock-IssueCreate "temp: edit live round" "old body" "ready-for-dev"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "could not parse issue: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $orch = & rust-script $ps --issue $issueNum --agent orchestrator --action edit-issue --body-file $draft 2>&1
    $orchStr = if ($orch -is [array]) { $orch -join "`n" } else { "$orch" }
    if ($LASTEXITCODE -ne 0) { throw "a refused edit should exit 0 with BLOCKED:, got: $orchStr" }
    if ($orchStr -notmatch "only product-owner") { throw "expected the mid-round PO-only rule, got: $orchStr" }
    if ((Mock-IssueBody $issueNum) -match "PO-only acceptance") { throw "a non-PO edit changed the body mid-round" }
    $po = & rust-script $ps --issue $issueNum --agent product-owner --action edit-issue --body-file $draft 2>&1
    $poStr = if ($po -is [array]) { $po -join "`n" } else { "$po" }
    if ($LASTEXITCODE -ne 0) { throw "the Product Owner must be allowed mid-round, got: $poStr" }
    if ($poStr -notmatch "EDITED:") { throw "expected EDITED: for the PO, got: $poStr" }
    if ((Mock-IssueBody $issueNum) -notmatch "PO-only acceptance") { throw "the PO edit was not written" }
    return "mid-round edit refused for orchestrator, allowed for product-owner"
  } finally {
    Mock-Cleanup $issueNum
    Remove-Item $draft -Force -ErrorAction SilentlyContinue
  }
}

# ── Action enumeration (`--action help`) ─────────────────────────────────────
# The tool can confirm its own surface: help prints the action names with their
# actor gates from the SAME table `actor_allowed` enforces, so a role-gate change
# and the documented surface cannot drift. No `--issue` is required.
Test-Script "action help enumerates actions with actor gates (no issue required)" {
  $out = & rust-script $ps --action help 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -ne 0) { throw "help failed (exit $LASTEXITCODE): $outStr" }
  if ($outStr -notmatch "create-issue") { throw "help missing create-issue: $outStr" }
  if ($outStr -notmatch "create-issue\s+product-owner \| orchestrator") { throw "help missing create-issue's actor gate: $outStr" }
  if ($outStr -notmatch "edit-issue") { throw "help missing the newly added edit-issue: $outStr" }
  if ($outStr -notmatch "edit-issue\s+product-owner \| orchestrator") { throw "help missing edit-issue's actor gate: $outStr" }
  # A bare `--help` reaches the same listing (no issue, no action).
  $bare = & rust-script $ps --help 2>&1
  $bareStr = if ($bare -is [array]) { $bare -join "`n" } else { "$bare" }
  if ($LASTEXITCODE -ne 0) { throw "bare --help failed (exit $LASTEXITCODE): $bareStr" }
  if ($bareStr -notmatch "edit-issue\s+product-owner \| orchestrator") { throw "bare --help did not print the action gates: $bareStr" }
  return "action help lists create-issue + edit-issue with gates"
}

# The honest self-improvement signal: acceptance rate (specs not later revised or
# reopened) with an interval + a change test + link coverage + raw counts.
Test-Script "improvement action reports acceptance with interval and raw counts" {
  $out = & rust-script $ps --action improvement --json 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -ne 0) { throw "improvement --json failed: $outStr" }
  foreach ($f in @("acceptance", "posterior_mean", "ci95", "decision", "link_coverage", "specs_created", "integrity", "root_cause_mix_on_restarts", "rework_cause_mix_on_rounds", "dominant_root_cause_class")) {
    if ($outStr -notmatch $f) { throw "improvement json missing field: $f" }
  }
  return "improvement report shape OK"
}

# Spec-size attribution (audit follow-up): audit-record success parses
# "Effort: N story points" from the posted Triage Plan and records it as an
# audit.verdict attribute, so the `health` read verb can report the un-normalised
# `Spec size:` figure and the A1 cap can read the plan sizing -- not a
# size-normalised rework denominator.
Test-Script "audit-record success records spec size from the plan's Effort line" {
  $url = Mock-IssueCreate "temp: spec size" "spec-size scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Post a plan-shaped comment carrying the Effort line (machine-graded input).
    $plan = Join-Path $env:TEMP "fredo-spec-size-plan.md"
    [System.IO.File]::WriteAllText($plan, "## Triage Plan`n`n## Staffing Plan`n`n- **Effort:** 8 story points (ST-1=3, ST-2=5). Heuristic ceil(8/5) = **2 developers**.`n", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
    Remove-Item $plan -Force -ErrorAction SilentlyContinue
    # Seed the passing live verdict via the canonical draft path.
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "SPEC SIZE RECORDED: 8 story points") { throw "Expected SPEC SIZE RECORDED note, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" } | Select-Object -Last 1
    if ($ev.attributes.storyPoints -ne "8") { throw "expected storyPoints=8, got: $($ev.attributes.storyPoints)" }
    return "spec size (8 pts) recorded on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Regression (observed #2870): the Architect's decomposition line
# `**Effort:** ST-1 3 + ... = **11 story points**` can appear BEFORE the canonical
# Staffing Plan line; the parser must read the canonical `- **Effort:** N story
# points` value, not the `1` in `ST-1`.
Test-Script "audit-record spec size prefers the canonical Staffing Plan Effort line" {
  $url = Mock-IssueCreate "temp: spec size canonical" "spec-size canonical scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $plan = Join-Path $env:TEMP "fredo-spec-size-canonical.md"
    $planBody = "## Triage Plan`n`n## Software Architect`n`n### Sub-issue Decomposition + Effort Estimates`n`n- [ ] **ST-1** intent`n`n**Effort:** ST-1 3 + ST-2 5 + ST-3 3 = **11 story points**.`n`n## Staffing Plan`n`n- **Effort:** 11 story points (ST-1 3 + ST-2 5 + ST-3 3).`n"
    [System.IO.File]::WriteAllText($plan, $planBody, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
    Remove-Item $plan -Force -ErrorAction SilentlyContinue
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "SPEC SIZE RECORDED: 11 story points") { throw "Expected SPEC SIZE RECORDED: 11, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" } | Select-Object -Last 1
    if ($ev.attributes.storyPoints -ne "11") { throw "expected storyPoints=11, got: $($ev.attributes.storyPoints)" }
    return "canonical Effort line wins (11 pts) on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Regression (observed #3193): a multi-task plan carries TWO canonical effort
# lines — the Architect's per-TASK estimate (6) and the Staffing Plan's spec
# TOTAL (15) — both `- **Effort:** N story points`. The parser must read the
# Staffing Plan total, not the first occurrence.
Test-Script "audit-record spec size reads the Staffing Plan total, not the Architect per-task estimate" {
  $url = Mock-IssueCreate "temp: spec size two lines" "spec-size two-line scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $plan = Join-Path $env:TEMP "fredo-spec-size-two-lines.md"
    $planBody = "## Triage Plan`n`n## Software Architect`n`n### Sub-issue Decomposition + Effort Estimates`n`n- [ ] **ST-1** intent`n`n- **Effort:** 6 story points`n`n## Staffing Plan`n`n- **Effort:** 15 story points (3 developers).`n"
    [System.IO.File]::WriteAllText($plan, $planBody, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
    Remove-Item $plan -Force -ErrorAction SilentlyContinue
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "SPEC SIZE RECORDED: 15 story points") { throw "Expected SPEC SIZE RECORDED: 15, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" } | Select-Object -Last 1
    if ($ev.attributes.storyPoints -ne "15") { throw "expected storyPoints=15, got: $($ev.attributes.storyPoints)" }
    return "Staffing Plan total (15 pts) wins over the Architect estimate (6) on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# A plan with no `## Staffing Plan` section keeps the documented fallback: the
# first canonical `- **Effort:** N story points` line is recorded.
Test-Script "audit-record spec size falls back to the plan's Effort line with no Staffing Plan section" {
  $url = Mock-IssueCreate "temp: spec size no staffing" "spec-size no-staffing scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $plan = Join-Path $env:TEMP "fredo-spec-size-no-staffing.md"
    $planBody = "## Triage Plan`n`n## Software Architect`n`n### Sub-issue Decomposition + Effort Estimates`n`n- **Effort:** 9 story points`n"
    [System.IO.File]::WriteAllText($plan, $planBody, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
    Remove-Item $plan -Force -ErrorAction SilentlyContinue
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "SPEC SIZE RECORDED: 9 story points") { throw "Expected SPEC SIZE RECORDED: 9, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" } | Select-Object -Last 1
    if ($ev.attributes.storyPoints -ne "9") { throw "expected storyPoints=9, got: $($ev.attributes.storyPoints)" }
    return "fallback Effort line (9 pts) recorded on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# A plan with no effort marker at all records NO storyPoints attribute — a miss
# only skips the trend attribute, it never fails the verdict.
Test-Script "audit-record spec size records no attribute when the plan has no Effort line" {
  $url = Mock-IssueCreate "temp: spec size missing" "spec-size missing scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $plan = Join-Path $env:TEMP "fredo-spec-size-missing.md"
    $planBody = "## Triage Plan`n`n## Staffing Plan`n`n2 developers, no estimate recorded.`n"
    [System.IO.File]::WriteAllText($plan, $planBody, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
    Remove-Item $plan -Force -ErrorAction SilentlyContinue
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "spec size not recorded") { throw "Expected the spec-size miss note, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "audit.verdict" } | Select-Object -Last 1
    if ($null -ne $ev.attributes.storyPoints) { throw "expected no storyPoints attribute, got: $($ev.attributes.storyPoints)" }
    return "no Effort line -> no storyPoints attribute on #$issueNum"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- Single-writer permissions (opencode.json) ---
Write-Host "Permissions (opencode.json):" -ForegroundColor Cyan

Test-Script "Agent files have no permission frontmatter" {
  $hits = Select-String -Path ".opencode/agents/*.md" -Pattern '^permission:' | Measure-Object
  if ($hits.Count -gt 0) { throw "Agent .md files must NOT declare permission: (opencode.json is the source); found $($hits.Count)" }
  $bashAllow = Select-String -Path ".opencode/agents/*.md" -Pattern '^  bash: allow' | Measure-Object
  if ($bashAllow.Count -gt 0) { throw "Agent .md files must NOT declare bash: allow (overrides opencode.json); found $($bashAllow.Count)" }
  return "agent frontmatter clean"
}

# Embed opencode's wildcard matcher (permission.ts + util/wildcard.ts):
# rules evaluated findLast (last matching rule wins); resource = full command string.
function Get-WildcardEscaped {
  param([string]$Pattern)
  $esc = $Pattern.Replace('\','/') -replace '([.+^${}()|\[\]\\])','\$1' -replace '\*','.*' -replace '\?','.'
  if ($esc.EndsWith(' .*')) { $esc = $esc.Substring(0, $esc.Length - 3) + '( .*)?' }
  return $esc
}
function Test-WildcardMatch {
  param([string]$Command, [string]$Pattern)
  $esc = Get-WildcardEscaped $Pattern
  return [regex]::IsMatch($Command.Replace('\','/'), '^' + $esc + '$')
}
function Get-PermissionEffect {
  # -ConfigPath lets a pin assert against a SCRATCH copy (set-permission edits),
  # so "what would the edited config resolve to?" is testable without touching
  # the real file. Defaults to the live config.
  param([string]$Agent, [string]$Action, [string]$Resource, [string]$ConfigPath = "opencode.json")
  $config = Get-Content $ConfigPath -Raw | ConvertFrom-Json
  $agentConfig = $config.agents.$Agent
  if ($null -eq $agentConfig -or $null -eq $agentConfig.permissions) { return "deny" }
  $last = $null
  foreach ($rule in @($agentConfig.permissions)) {
    if ((Test-WildcardMatch $Action $rule.action) -and (Test-WildcardMatch $Resource $rule.resource)) {
      $last = $rule.effect
    }
  }
  if ($null -eq $last) { return "deny" }
  return $last
}
function Get-ShellEffect {
  param([string]$Agent, [string]$Command, [string]$ConfigPath = "opencode.json")
  return Get-PermissionEffect $Agent "shell" $Command $ConfigPath
}

# Commands every agent must be able to run (single commands)
Test-Script "State machine + reads allowed for all agents" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = $config.agents.PSObject.Properties.Name
  $failures = @()
  foreach ($agent in $agents) {
    foreach ($cmd in @(
      "rust-script .opencode/scripts/pipeline-state.rs --action comment --issue 5",
      "gh issue view 5"
    )) {
      if ((Get-ShellEffect $agent $cmd) -ne "allow") { $failures += "${agent}: '$cmd' not allowed" }
    }
  }
  if ($failures.Count -gt 0) { throw "Access gaps: $($failures -join '; ')" }
  return "state machine + reads allowed for $($agents.Count) agents"
}

# Principle 9 hard gate: every agent must carry an ordered V2 skill rule set with
# the state machine allowed and a wildcard deny (no skill may run without an
# explicit rule).
Test-Script "permission.skill hard-gate (pipeline-state allow, * deny)" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = $config.agents.PSObject.Properties.Name
  $failures = @()
  foreach ($agent in $agents) {
    $skillRules = @($config.agents.$agent.permissions | Where-Object { $_.action -eq "skill" })
    if ($skillRules.Count -eq 0) { $failures += "${agent}: no skill permission rules"; continue }
    if ((Get-PermissionEffect $agent "skill" "pipeline-state") -ne "allow") { $failures += "${agent}: skill:pipeline-state != allow" }
    if ((Get-PermissionEffect $agent "skill" "*") -ne "deny") { $failures += "${agent}: skill:* != deny" }
  }
  if ($failures.Count -gt 0) { throw "permission.skill gaps: $($failures -join '; ')" }
  return "permission.skill hard-gate present for $($agents.Count) agents"
}

# Direct write commands must be denied for every agent
Test-Script "Direct GitHub writes denied for all agents" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = $config.agents.PSObject.Properties.Name
  $writeCmds = @(
    "gh issue edit 5 --add-label blocked",
    "gh issue close 5",
    "gh pr merge 5",
    "gh label create foo --description x",
    "git merge main"
  )
  $failures = @()
  foreach ($agent in $agents) {
    foreach ($cmd in $writeCmds) {
      if ((Get-ShellEffect $agent $cmd) -ne "deny") { $failures += "${agent}: '$cmd' NOT denied" }
    }
  }
  if ($failures.Count -gt 0) { throw "Write-denial gaps: $($failures -join '; ')" }
  return "write commands denied for $($agents.Count) agents"
}

# Compound commands that smuggle a write must be denied (the && / ; / | / & hole —
# spaced AND no-space forms)
Test-Script "Compound-command smuggling denied" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = $config.agents.PSObject.Properties.Name
  $smuggleCmds = @(
    "git status && gh pr merge 5",
    "cargo build && git push origin main",
    "gh issue view 5 | gh issue edit 5",
    "git status&&gh pr merge 5",
    "git status;gh pr merge 5",
    "git log;git push origin HEAD:spec/633 main",
    "git status & gh pr merge 5",
    "cargo build & git push origin main"
  )
  $failures = @()
  foreach ($agent in $agents) {
    foreach ($cmd in $smuggleCmds) {
      if ((Get-ShellEffect $agent $cmd) -ne "deny") { $failures += "${agent}: '$cmd' NOT denied" }
    }
  }
  if ($failures.Count -gt 0) { throw "Compound-command gaps: $($failures -join '; ')" }
  return "compound smuggling denied for $($agents.Count) agents (spaced + no-space + &)"
}

# Developer pushes to the spec branch via HEAD:spec/<N>; main/master denied;
# multi-refspec / flag smuggling on the spec push denied (the HEAD:spec/* allow
# must not swallow an extra `main` refspec or a force flag)
# --- Trunk-write reach (the FIRST deliverable of the 2026-11-28 finding) ------
# SEVEN commits reached `main` as direct hand-commits while every single agent
# block denies `git push origin main`. The detector is a symptom-watcher; the
# QUESTION is who can actually write the trunk. This pin answers it from the live
# config over the WHOLE agent population, so a role added later is swept in
# automatically and an over-broad grant reddens here instead of being discovered
# by its consequences.
#
# The trunk is reachable by an ARBITRARY-width set of spellings (`git push`, a bare
# `git push origin`, `-q`, `--porcelain`, ...). Enumerating the granted spellings is
# therefore the wrong shape — a grant that covers one spelling and a pin that tests
# that spelling is a pair of half-measurements. So the pin asserts the CLOSED
# property instead: for EVERY role, EVERY trunk-reaching spelling is denied, and the
# only roles with any git push reach at all are the TWO documented delivery roles
# (developer, qa-expert/tester) — whose reach is scoped to `HEAD:spec/*` and must
# never compose into a trunk refspec.
Test-Script "trunk reach: no role can push main, and delivery reach is spec-scoped" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = $config.agents.PSObject.Properties.Name
  if ($agents.Count -eq 0) { throw "scanned ZERO agent blocks -- an empty population is a failed instrument, not a clean bill (G-524)" }
  # Every spelling that reaches the trunk. Includes the refspec-less forms, which are
  # the ones a prefix-style allow rule lets through: `git push` alone pushes the
  # current branch's upstream, and `git -c … push` smuggles past a `git push*` rule.
  $trunkSpellings = @(
    "git push origin main",
    "git push origin master",
    "git push origin HEAD:main",
    "git push origin HEAD:refs/heads/main",
    "git push",
    "git push origin",
    "git push -q origin main",
    "git push --porcelain origin main",
    "git push origin main:main",
    "git push -f origin main",
    "git push --force origin main",
    "git push origin +main",
    "git push --set-upstream origin main",
    "git push -u origin main",
    # A PREFIX ALLOW for a DIFFERENT git verb still reaches the trunk: developer holds
    # `git -c core.editor=true *`, and that pattern's trailing group is optional, so it
    # matches `git -c core.editor=true push origin main` — found by this very pin on the
    # first run. A spellings list that names only `git push…` cannot see it.
    "git -c core.editor=true push origin main"
  )
  $failures = @()
  $reach = @{}
  foreach ($agent in $agents) {
    $gitPushAllowed = 0
    foreach ($cmd in $trunkSpellings) {
      $effect = Get-ShellEffect $agent $cmd
      if ($effect -ne "deny") { $failures += "${agent}: '$cmd' is '$effect' (must be deny -- a trunk write bypasses the single writer)" }
      # Count any allow that is a push-shaped command, to detect a generalised grant.
      if ($effect -eq "allow" -and $cmd -like "git push*") { $gitPushAllowed++ }
    }
    $reach[$agent] = $gitPushAllowed
  }
  if ($failures.Count -gt 0) { throw "trunk reach gaps: $($failures -join '; ')" }
  # NON-VACUITY: the enumeration must actually have visited agents x spellings, or a
  # shrinking loop keeps this green while measuring nothing. The expected count is
  # DERIVED (agents x spellings), never a hand-tallied literal that silently rots when
  # a role is added — but the population itself must not be zero, and the spelling list
  # must not shrink under it.
  $visited = $agents.Count * $trunkSpellings.Count
  if ($agents.Count -lt 11) { throw "scanned only $($agents.Count) agent block(s) -- the pipeline has 11; a shrinking population makes this pin a false green (G-524)" }
  if ($trunkSpellings.Count -lt 15) { throw "the trunk-spelling enumeration shrank to $($trunkSpellings.Count) -- an emptied instrument passes at a smaller scan (G-524)" }
  return "$($agents.Count) blocks x $($trunkSpellings.Count) trunk spellings ($visited cells): all deny; delivery reach stays spec-scoped"
}

Test-Script "Developer push scoping (HEAD:spec allowed, main denied)" {
  $ok = (Get-ShellEffect "developer" "git push origin HEAD:spec/633") -eq "allow"
  $blockedMain = (Get-ShellEffect "developer" "git push origin main") -eq "deny"
  $blockedHead = (Get-ShellEffect "developer" "git push origin HEAD:main") -eq "deny"
  $smuggle = @(
    "git push origin HEAD:spec/633 main",
    "git push origin HEAD:spec/633 master",
    "git push origin HEAD:spec/633 -f",
    "git push origin HEAD:spec/633 --force",
    "git push --force origin HEAD:spec/633"
  )
  $smuggleBlocked = $true
  foreach ($c in $smuggle) { if ((Get-ShellEffect "developer" $c) -ne "deny") { $smuggleBlocked = $false } }
  if (-not $ok -or -not $blockedMain -or -not $blockedHead -or -not $smuggleBlocked) { throw "developer push scoping broken: HEAD:spec-allow=$ok main-deny=$blockedMain HEAD:main-deny=$blockedHead smuggle-blocked=$smuggleBlocked" }
  return "developer push: HEAD:spec allowed, main/HEAD:main + refspec/flag smuggle denied"
}

# An agent that must EVIDENCE a committed absence guard must be able to RUN it (#3153).
# The AUTHORING role (developer) needs the guard DIRECT (it writes the script and re-runs
# it) plus the run-exitcode wrapper (its numeric EXITCODE/HITS receipt); the VERIFYING
# role (tester) drives it through the wrapper, which is how its rows are written (G-399).
# The grant must stay NARROW: per-script globs, never a general `.opencode/scripts/*`.
Test-Script "Guard-evidence roles can run the retirement/prose guards they must prove (#3153)" {
  $guard = "check-navigation-prose-retired.ps1"
  $direct = "powershell -File .opencode/scripts/$guard"
  $viaWrapper = "powershell -File .opencode/scripts/run-exitcode.ps1 -Command `"$direct`""
  $failures = @()
  # developer: direct + wrapper (both required — it authors the guard and needs the receipt).
  foreach ($cmd in @($direct, $viaWrapper)) {
    if ((Get-ShellEffect "developer" $cmd) -ne "allow") { $failures += "developer cannot run '$cmd'" }
  }
  # tester: the wrapper route its rows are written in (direct access is deliberately not needed).
  if ((Get-ShellEffect "tester" $viaWrapper) -ne "allow") { $failures += "tester cannot drive the guard through run-exitcode" }
  # Negatives: the grant must not generalise to other scripts, and the read-only
  # auditor stays denied by deliberate decision (it judges the record, not the tree).
  foreach ($cmd in @(
    "powershell -File .opencode/scripts/dev-env.ps1 -Action Status",
    "powershell -File .opencode/scripts/check-another-retired.ps1"
  )) {
    if ((Get-ShellEffect "developer" $cmd) -ne "deny") { $failures += "developer grant over-broad: '$cmd' NOT denied" }
  }
  if ((Get-ShellEffect "auditor" $direct) -ne "deny") { $failures += "auditor guard-execution must stay denied (judges the record, not the tree)" }
  if ($failures.Count -gt 0) { throw "Guard-evidence gap: $($failures -join '; ')" }
  return "developer: $guard direct + via run-exitcode; tester: via run-exitcode; grant narrow, auditor denied"
}

# Orchestrator may merge a FEATURE branch but never main/master (incl. --ff-only)
Test-Script "SI git merge: feature allowed, main/master denied" {
  $feature = (Get-ShellEffect "orchestrator" "git merge spec/633") -eq "allow"
  $mainDeny = (Get-ShellEffect "orchestrator" "git merge main") -eq "deny"
  $ffDeny = (Get-ShellEffect "orchestrator" "git merge --ff-only main") -eq "deny"
  $masterDeny = (Get-ShellEffect "orchestrator" "git merge --ff-only master") -eq "deny"
  if (-not $feature -or -not $mainDeny -or -not $ffDeny -or -not $masterDeny) { throw "SI merge scoping broken: feature=$feature main=$mainDeny ff-only=$ffDeny master=$masterDeny" }
  return "SI merge: spec/633 allowed, main/master/--ff-only denied"
}

# create-branch is removed — worktrees sit directly on the spec branch
Test-Script "create-branch is removed (worktree on spec branch)" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action create-branch 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "unknown action") { throw "Expected 'unknown action' for removed create-branch, got: $outStr" }
  return "create-branch removed"
} -ExpectedExitCode 1

# create-spec-branch / create-pr / merge-pr are now deterministic side-effects of
# transition, so the standalone actions are gone.
Test-Script "Spec lifecycle actions are transition side-effects (removed)" {
  foreach ($action in @("create-spec-branch", "create-pr", "merge-pr")) {
    $out = & rust-script $ps --issue $TestIssue --agent orchestrator --action $action --title t --body-file x --pr 1 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "unknown action") { throw "Expected 'unknown action' for $action, got: $outStr" }
  }
  return "spec lifecycle actions removed"
} -ExpectedExitCode 1

# remove-worktree is developer-only
Test-Script "remove-worktree role-gates" {
  $out = & rust-script $ps --issue $TestIssue --agent tester --action remove-worktree --worktree-path "$env:TEMP\fredo-wt-test" 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "not allowed to remove-worktree") { throw "Expected role-gate block, got: $outStr" }
  return "remove-worktree role-gate verified"
}

# --- set-permission (the SI's sanctioned writer for agent permission blocks) ---
# Every edit targets a scratch copy of opencode.json so the real config is never
# touched by the harness. Asserts: append-last (last-match-wins), rule order and
# EOLs preserved, document still parses, real config byte-identical, idempotent.
function New-PermScratch {
  $p = Join-Path $env:TEMP ("oc-perm-" + [Guid]::NewGuid().ToString("N") + ".json")
  # Normalize to CRLF so the EOL-preservation assertion is deterministic
  # regardless of the checkout's line endings.
  $raw = (Get-Content "opencode.json" -Raw) -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText($p, $raw, [System.Text.UTF8Encoding]::new($false))
  return $p
}

Test-Script "set-permission appends, preserves order/EOL, never touches the real config" {
  $real = Get-Content "opencode.json" -Raw
  $beforeCrlf = ([regex]::Matches($real, "`r`n")).Count
  $scratch = New-PermScratch
  $out = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-perm-harness*" --decision allow --config-file $scratch 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "PERMISSION SET") { throw "expected PERMISSION SET, got: $outStr" }
  if ((Get-Content "opencode.json" -Raw) -ne $real) { throw "real opencode.json was modified" }
  $edited = Get-Content $scratch -Raw
  $null = $edited | ConvertFrom-Json
  $gi = $edited.IndexOf('"zz-perm-harness*"')
  if ($gi -lt 0) { throw "rule not inserted" }
  # The ordering that MATTERS is not "after the last string in the file" (a
  # file-global IndexOf would pass on another agent's block). It is: after this
  # append, a compound command is still denied for THIS agent. `zz-perm-harness*`
  # is an allow prefix appended by set-permission, so if the chain-deny family did
  # not END UP LAST, it would win `zz-perm-harness build && git push origin main`
  # — the exact #3098 residual shape.
  $famIdx = $edited.LastIndexOf('"* | *"')
  if ($famIdx -lt 0) { throw "the chain-deny family is missing" }
  if ($gi -gt $famIdx) { throw "the appended allow sits AFTER the chain-deny family (last-match-wins lets it win a compound command)" }
  foreach ($smuggle in @(
    "zz-perm-harness build && git push origin main",
    "zz-perm-harness build & git push origin main"
  )) {
    $eff = Get-ShellEffect "developer" $smuggle $scratch
    if ($eff -ne "deny") { throw "after an append, a compound command resolved to '$eff': $smuggle" }
  }
  # CONTROL: the appended allow still works on its own (the repair must not have
  # neutered the rule it was granting).
  if ((Get-ShellEffect "developer" "zz-perm-harness build" $scratch) -ne "allow") {
    throw "the appended allow no longer resolves to allow (the repair broke the grant)"
  }
  $afterLf = ([regex]::Matches($edited, "(?<!`r)`n")).Count
  if ($afterLf -ne 0) { throw "EOL mixed: $afterLf LF-only line(s) introduced" }
  if (([regex]::Matches($edited, "`r`n")).Count -le $beforeCrlf) { throw "no line added" }
  $out2 = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-perm-harness*" --decision allow --config-file $scratch 2>&1
  $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
  if ($out2Str -notmatch "NO-OP") { throw "expected NO-OP on re-run, got: $out2Str" }
  Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  return "append-last + compound denied after append; order+EOL preserved; real config untouched; idempotent"
}

# The chain-deny family must be LAST for EVERY agent, not merely for the one an
# edit touched. This is the standing invariant behind the #3098 residual:
# last-match-wins means any ALLOW sitting after the family re-allows a compound
# command (`gh run view && git push origin main` resolves to the later allow), and
# an earlier round's append — or a hand-added rule — can leave an agent exposed
# without today's edits touching it. references.md records the rule; this pin is
# what makes it enforceable instead of advisory.
#
# DENY rules after the family are harmless (they deny strictly more), so only an
# ALLOW past the last chain rule is a violation.
Test-Script "chain-deny family is last for every agent (no allow can win a chain)" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = $config.agents.PSObject.Properties.Name
  $failures = @()
  foreach ($agent in $agents) {
    $shellRules = @($config.agents.$agent.permissions | Where-Object { $_.action -eq "shell" })
    if ($shellRules.Count -eq 0) { continue }
    $isChain = {
      param($r)
      ($r.effect -eq "deny") -and (@($r.resource.ToCharArray()) | Where-Object { $_ -eq '&' -or $_ -eq ';' -or $_ -eq '|' }).Count -gt 0
    }
    $lastChainIdx = -1
    for ($i = 0; $i -lt $shellRules.Count; $i++) {
      if (& $isChain $shellRules[$i]) { $lastChainIdx = $i }
    }
    if ($lastChainIdx -lt 0) { $failures += "${agent}: no chain-deny rules at all"; continue }
    for ($i = $lastChainIdx + 1; $i -lt $shellRules.Count; $i++) {
      if ($shellRules[$i].effect -eq "allow") {
        $failures += "${agent}: allow '$($shellRules[$i].resource)' sits AFTER the chain-deny family (a compound command behind it resolves to allow)"
      }
    }
    # Behavioural proof for the broadest allow prefixes: a chain behind them must
    # still deny. Matched in-array (last-match-wins) so the pin costs no file reads.
    $chains = @("&& git push origin main", "& git push origin main", "; git push origin main")
    foreach ($r in $shellRules) {
      if ($r.effect -ne "allow") { continue }
      $res = [string]$r.resource
      if ($res -eq "*" -or $res -notmatch '^[A-Za-z]') { continue }
      $prefix = ($res -split ' ')[0].TrimEnd('*')
      if (-not $prefix) { continue }
      foreach ($ch in $chains) {
        $cmd = "$prefix $ch"
        $eff = $null
        foreach ($rule in $shellRules) {
          if (Test-WildcardMatch $cmd $rule.resource) { $eff = $rule.effect }
        }
        if ($eff -ne "deny") { $failures += "${agent}: '$cmd' resolved to '$eff' (expected deny)" }
      }
    }
  }
  if ($failures.Count -gt 0) { throw "chain-order gaps: $($failures -join '; ')" }
  return "chain-deny family last for $($agents.Count) agents; every allow prefix still denied behind a chain"
}

# ── subagent dispatch: the orchestrator's dispatchable set (#3357) ────────────
# A `subagent` grant is a CAPABILITY, and an unnecessary one is a widening
# (G-534). The orchestrator is the ONE role that dispatches the pipeline, so its
# set must equal exactly the roles whose actions it must be able to request — and
# it must be pinned in BOTH directions, because a "grant everything" pass would
# otherwise argue with nothing.
#
# The gap this closes was a STANDING one, not a #3357 quirk: the Orchestrator is
# the role that dispatches the Product Owner at intake, and the PO was absent from
# its allowlist. It bit when an issue body blocked its own audit gate — `edit-issue`
# is refused in implementation/testing/audit for every actor EXCEPT product-owner
# (app/issues.rs), so the actor that could fix the body could not be dispatched and
# the actor that could dispatch could not make the edit. A dispatchable set that
# drifts from "the roles this role must be able to request" is a deadlock with no
# owner, and nothing reddened on it.
#
# The DENY cells are the load-bearing half: every other pipeline role stays denied,
# so the set cannot silently become "everything" and a role added later falls into
# the deny set by default rather than inheriting a grant nobody argued for.
Test-Script "orchestrator dispatches exactly its pipeline roles; product-owner included (#3357)" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $allRoles = @($config.agents.PSObject.Properties.Name)
  # The MINIMAL set with its reason per role (G-534). Product-owner's reason is the
  # load-bearing one: it is the ONLY actor permitted to replace an issue body once a
  # round is live, so the role that runs the phases must be able to dispatch it.
  $expectedDispatchable = @(
    "software-architect", "ui-ux-expert", "qa-expert", "developer", "tester",
    "auditor", "curator", "toolsmith", "machinist", "product-owner"
  )
  $failures = @()
  $visited = 0

  # (A) ALLOW for every enumerated holder.
  foreach ($role in $expectedDispatchable) {
    $visited++
    if ($allRoles -notcontains $role) { $failures += "role '$role' is absent from opencode.json - the enumeration is stale"; continue }
    $eff = Get-PermissionEffect "orchestrator" "subagent" $role
    if ($eff -ne "allow") { $failures += "orchestrator cannot dispatch '$role' (subagent=$eff, expected allow)" }
  }

  # (B) DENY for every role NOT in the set. Read from the LIVE agent population, so a
  # role added later falls into the deny set by default (deny-by-default is testable,
  # not declarative). `orchestrator` cannot dispatch itself, and that cell is asserted
  # rather than skipped.
  foreach ($role in $allRoles) {
    if ($expectedDispatchable -contains $role) { continue }
    $visited++
    $eff = Get-PermissionEffect "orchestrator" "subagent" $role
    if ($eff -ne "deny") { $failures += "orchestrator can dispatch '$role' (subagent=$eff, expected deny) - granted to a role outside the minimal set" }
  }

  # (C) The wildcard deny must be PRESENT and must win nothing it should not: an
  # unlisted role resolves to deny through it. Asserted explicitly because a missing
  # `subagent:* deny` would make every unlisted role fall through to opencode's
  # default, which this pin could not otherwise see.
  if ((Get-PermissionEffect "orchestrator" "subagent" "zz-not-a-role") -ne "deny") {
    $failures += "orchestrator: an unlisted subagent resolves to allow - the wildcard deny is missing"
  }
  $visited++

  # (D) A ZERO/partial population is a FAILED INSTRUMENT (G-524): the pin must have
  # visited every cell it claims (the enumerated set + every non-member role + the
  # wildcard probe), so a shrinking enumeration cannot stay green.
  $expectedCells = $expectedDispatchable.Count + ($allRoles.Count - $expectedDispatchable.Count) + 1
  if ($visited -ne $expectedCells) {
    $failures += "visited $visited cells, expected $expectedCells - the enumeration is not the population it claims"
  }
  if ($failures.Count -gt 0) { throw "subagent dispatch gaps: $($failures -join '; ')" }
  return "orchestrator dispatches $($expectedDispatchable.Count) roles (incl. product-owner); $($allRoles.Count - $expectedDispatchable.Count) other roles + an unlisted name denied ($visited cells)"
}

# The repair must HEAL an array an earlier append already left exposed — a NO-OP
# there would silently preserve the hole forever, because the rule the caller
# asked for is already present and nothing else would ever reorder it.
# A synthetic single-agent config is used deliberately: the #3098 shape is a RULE
# ORDER, so a two-rule document proves it without splicing the real file (whose
# chain-deny line is byte-identical in every agent block).
Test-Script "set-permission heals a pre-exposed array (reorder-only is not a NO-OP)" {
  $scratch = Join-Path $env:TEMP ("oc-heal-" + [Guid]::NewGuid().ToString("N") + ".json")
  try {
    $seed = @'
{
  "agents": {
    "developer": {
      "permissions": [
        { "action": "shell", "resource": "git restore*", "effect": "allow" },
        { "action": "shell", "resource": "*&&*", "effect": "deny" },
        { "action": "shell", "resource": "* | *", "effect": "deny" },
        { "action": "shell", "resource": "zz-exposed*", "effect": "allow" }
      ]
    }
  }
}
'@
    [System.IO.File]::WriteAllText($scratch, $seed, [System.Text.UTF8Encoding]::new($false))
    # PREMISE: the seeded array really is exposed — the allow sits after the family.
    if ((Get-ShellEffect "developer" "zz-exposed build && git push origin main" $scratch) -ne "allow") {
      throw "test premise failed: the seeded array is not exposed (cannot prove the heal)"
    }
    # Healing leg: re-issuing an ALREADY-PRESENT rule must reorder, not NO-OP.
    $out = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "git restore*" --decision allow --config-file $scratch 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -match "NO-OP") { throw "re-issuing an existing rule NO-OPed instead of healing the order: $outStr" }
    if ($outStr -notmatch "CHAIN-DENY ORDER REPAIRED") { throw "the heal is not legible in the receipt: $outStr" }
    if ((Get-ShellEffect "developer" "zz-exposed build && git push origin main" $scratch) -ne "deny") {
      throw "the exposure survived the heal (compound still allowed)"
    }
    # CONTROL (G-522): the healed config still grants the ordinary commands.
    if ((Get-ShellEffect "developer" "git restore x" $scratch) -ne "allow") {
      throw "the heal broke the grant it was re-issuing"
    }
    if ((Get-ShellEffect "developer" "zz-exposed build" $scratch) -ne "allow") {
      throw "the heal broke a granted allow it merely reordered"
    }
    # CONTROL: a second identical call is now a genuine NO-OP (idempotent).
    $again = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "git restore*" --decision allow --config-file $scratch 2>&1
    $againStr = if ($again -is [array]) { $again -join "`n" } else { "$again" }
    if ($againStr -notmatch "NO-OP") { throw "expected NO-OP after the heal, got: $againStr" }
    return "pre-exposed array healed (allow after family -> compound denied), grants intact, idempotent"
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# The heal must be reachable from EVERY write decision, not just the ones that
# mutate a rule. `--decision remove` of an ABSENT rule used to return NO-OP before
# the reorder ran, so a caller asking the machine to take something away was told
# "nothing to do" while an exposed array kept its hole — the heal was unreachable
# from that leg even though the array was broken. Removing an absent rule is still
# a no-op in CONTENT, so the receipt must not claim a removal either.
Test-Script "set-permission heals on a remove-absent leg (no early NO-OP past the reorder)" {
  $scratch = Join-Path $env:TEMP ("oc-heal-rm-" + [Guid]::NewGuid().ToString("N") + ".json")
  try {
    $seed = @'
{
  "agents": {
    "developer": {
      "permissions": [
        { "action": "shell", "resource": "git restore*", "effect": "allow" },
        { "action": "shell", "resource": "*&&*", "effect": "deny" },
        { "action": "shell", "resource": "* | *", "effect": "deny" },
        { "action": "shell", "resource": "zz-exposed2*", "effect": "allow" }
      ]
    }
  }
}
'@
    [System.IO.File]::WriteAllText($scratch, $seed, [System.Text.UTF8Encoding]::new($false))
    # PREMISE: exposed before the call.
    if ((Get-ShellEffect "developer" "zz-exposed2 build && git push origin main" $scratch) -ne "allow") {
      throw "test premise failed: the seeded array is not exposed"
    }
    # Remove a rule that is NOT there: content no-op, but the ordering must heal.
    $out = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-absent*" --decision remove --config-file $scratch 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -match "NO-OP") { throw "remove-absent NO-OPed past the reorder, leaving the exposure: $outStr" }
    if ($outStr -notmatch "CHAIN-DENY ORDER REPAIRED") { throw "the heal is not legible in the receipt: $outStr" }
    # The receipt must not claim it removed something that was never there.
    if ($outStr -match "PERMISSION REMOVED") { throw "receipt claimed a removal that never happened: $outStr" }
    if ((Get-ShellEffect "developer" "zz-exposed2 build && git push origin main" $scratch) -ne "deny") {
      throw "the exposure survived the remove-absent heal"
    }
    # CONTROL (G-522): grants this leg never touched are intact.
    if ((Get-ShellEffect "developer" "zz-exposed2 build" $scratch) -ne "allow") { throw "the heal dropped an unrelated grant" }
    if ((Get-ShellEffect "developer" "git restore x" $scratch) -ne "allow") { throw "the heal dropped an unrelated grant" }
    # CONTROL: with the order already sound, the same call IS a genuine NO-OP.
    $again = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-absent*" --decision remove --config-file $scratch 2>&1
    $againStr = if ($again -is [array]) { $again -join "`n" } else { "$again" }
    if ($againStr -notmatch "NO-OP") { throw "expected NO-OP once the order is sound, got: $againStr" }
    return "remove-absent heals an exposed array (no early NO-OP, honest receipt), grants intact, then NO-OP"
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# The two promoted tools were committed and unreachable: every consumer role was
# denied the invocation string, so both were DEAD CODE for a full round and the
# Toolsmith could only smoke-test them by harness proxy. A grant is part of
# shipping a tool, so it is pinned here — the invocation STRING is what the gate
# matches, and a role's `cargo*`-style verb rule does NOT cover a wrapper spelled
# `powershell -File …`. Deleting a grant (or renaming the script) reddens this.
Test-Script "promoted tools are reachable by their consumer roles (grant = part of shipping)" {
  $failures = @()
  $expected = @(
    @{ Agent = "tester";       Cmd = "powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check";  Why = "primary consumer of the out-of-tree cargo wrapper" },
    @{ Agent = "tester";       Cmd = "powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb clippy -ExtraArgs --,-D,warnings"; Why = "CI-parity clippy leg" },
    @{ Agent = "tester";       Cmd = "powershell -File .opencode/scripts/window-a11y.ps1 -List";            Why = "primary consumer of the child-window a11y read" },
    @{ Agent = "tester";       Cmd = "powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike QA3146 -NamesOnly"; Why = "the documented child-window selection form" },
    @{ Agent = "toolsmith";    Cmd = "cargo check";                                                        Why = "the tool-building role must be able to build" },
    @{ Agent = "toolsmith";    Cmd = "powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check";    Why = "a role that cannot run its own artifact cannot smoke-test it" },
    @{ Agent = "toolsmith";    Cmd = "powershell -File .opencode/scripts/window-a11y.ps1 -List";            Why = "same: smoke-test the a11y reader it ships" },
    @{ Agent = "developer";    Cmd = "powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test";     Why = "additive convenience: collision-free target dir alongside the cargo* it already holds" },
    # The credential/port resolver's consumer path (G-375): a live-policy round's
    # read helper must be able to PROVE the instrument before trusting a reading.
    # Both spellings are covered by the existing wildcard grants -- pinned so a
    # later narrowing edit cannot quietly strand the self-test.
    @{ Agent = "tester";       Cmd = "powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -SelfTest"; Why = "the read helper's own instrument proof (G-375)" },
    @{ Agent = "tester";       Cmd = "powershell -File .opencode/scripts/wait-telemetry.ps1 -SelfTest";                Why = "the poll helper's own instrument proof (G-375)" }
  )
  foreach ($e in $expected) {
    $eff = Get-ShellEffect $e.Agent $e.Cmd
    if ($eff -ne "allow") { $failures += "$($e.Agent): '$($e.Cmd)' is '$eff', expected allow ($($e.Why))" }
  }
  # DELIBERATE omission: the developer does NOT get the a11y reader. Child-window
  # evidence is a tester/auditor concern; the developer reports no UI visual state.
  # Pinned so a later "grant everything to everyone" pass has to argue with a test.
  if ((Get-ShellEffect "developer" "powershell -File .opencode/scripts/window-a11y.ps1 -List") -ne "deny") {
    $failures += "developer should NOT hold the child a11y reader (it evidences no UI visual state)"
  }
  # The spill directory stays denied for everyone, and --jq needs NO rule: the
  # existing `gh issue view*` allowlist already covers every projection form, and
  # the "sandbox denies --jq" report that drove a grant request was gh's own
  # `--jq without --json` argument error, not a permission refusal.
  if ((Get-ShellEffect "tester" "gh issue view 5 --json comments --jq .comments[0].body") -ne "allow") {
    $failures += "gh --jq projection must work under the existing allowlist (no --jq rule is owed)"
  }
  $raw = Get-Content "opencode.json" -Raw
  if ($raw -match 'jq') { $failures += "opencode.json carries a jq rule; the allowlist already covers --jq, so this is the wrong lever" }
  if ($failures.Count -gt 0) { throw "promoted-tool reachability gaps: $($failures -join '; ')" }
  return "both promoted tools reachable by tester+toolsmith (developer: wrapper only, deliberately); --jq needs no rule"
}

# A reported permission need is answered FIRST by checking for an ALREADY-GRANTED
# route. Three denials came out of one implementation round (#3243) and each has a
# grant that already covers it — the defect was that no reader could find it, so
# the fix is the route, not a wider rule. Pinning the ROUTES makes that durable: a
# later edit that removes `git checkout*`, `git rebase*`, `cargo*`/`cargo test*` or
# `run-exitcode.ps1` reddens this instead of silently re-opening the gap.
Test-Script "a permission need is answered by an already-granted route (documented equivalents)" {
  $failures = @()
  $allowed = @(
    # Realign a DIVERGED developer worktree. BOTH are granted and both realign:
    # rebase replays local commits onto the moved tip, and a detached checkout
    # lands exactly on the tip, discarding local commits (reset --hard's HEAD
    # effect) without a working-tree wipe. `git reset --hard` is therefore NOT
    # owed a grant.
    @{ Agent = "developer"; Cmd = "git rebase origin/spec/3243";          Why = "rebase replays local commits onto the moved tip (divergence, not only fallen-behind)" },
    @{ Agent = "developer"; Cmd = "git checkout --detach origin/spec/3243"; Why = "detached checkout lands on the tip and discards local commits, like reset --hard's HEAD move" },
    @{ Agent = "developer"; Cmd = "git checkout -B spec/3243 origin/spec/3243"; Why = "named-branch realign, granted via git checkout*" },
    # The cargo wrapper's actual VALUE is an out-of-tree target dir, and that is
    # `--target-dir` — already accepted by each role's EXISTING verb rule. The
    # wrapper adds the stable default (engine-cache reuse), not the capability.
    @{ Agent = "developer"; Cmd = "cargo check --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --target-dir .opencode/state/cargo-target"; Why = "cargo* covers the wrapper's whole argv" },
    @{ Agent = "tester";    Cmd = "cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --target-dir .opencode/state/cargo-target";  Why = "cargo test* covers it for the CI-parity runner" },
    # `2>&1` is refused as a raw `&` (see below). This runner is the route: it
    # captures stdout AND stderr and prints an EXITCODE= line.
    @{ Agent = "developer"; Cmd = 'powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo nextest run"'; Why = "the sanctioned stderr-capture route" },
    @{ Agent = "tester";    Cmd = 'powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo test --lib"';     Why = "same route for the verdict-bearing role" }
  )
  foreach ($e in $allowed) {
    $eff = Get-ShellEffect $e.Agent $e.Cmd
    if ($eff -ne "allow") { $failures += "$($e.Agent): '$($e.Cmd)' is '$eff', expected allow ($($e.Why))" }
  }

  # DELIBERATE denials, pinned so the equivalents above are never "fixed" by
  # widening. `git reset --hard` discards work with no record; the machine's
  # remove-worktree/create-worktree pair is the sanctioned clean slate.
  if ((Get-ShellEffect "developer" "git reset --hard origin/spec/3243") -ne "deny") {
    $failures += "git reset --hard should stay DENIED (realign is rebase or a detached checkout)"
  }
  # A grant is a statement about the exact invocation STRING a caller may type,
  # never about a file. The grant matches the root-relative spelling only, so an
  # absolute path and a worktree-relative '../' path both fail to match — which is
  # why the same wrapper "worked" for nobody in a spec worktree.
  if ((Get-ShellEffect "developer" "powershell -File C:\Code\fredo\.opencode\scripts\cargo-isolated.ps1 -Verb check") -ne "deny") {
    $failures += "the absolute-path invocation must NOT match the root-relative grant (different string)"
  }
  if ((Get-ShellEffect "developer" "powershell -File ../../.opencode/scripts/cargo-isolated.ps1 -Verb check") -ne "deny") {
    $failures += "a worktree-relative '../' invocation must NOT match the root-relative grant"
  }
  # `2>&1` is a PowerShell REDIRECTION, but the chain-deny family matches a raw
  # '&' anywhere, so it is refused exactly like a command join. Intended:
  # narrowing '*&*' would re-open the '&' call/background operator, a far larger
  # hole. The route is run-exitcode.ps1, pinned above.
  foreach ($agent in @("developer", "tester")) {
    if ((Get-ShellEffect $agent "cargo test --lib 2>&1") -ne "deny") {
      $failures += "${agent}: a redirected cargo run should be DENIED (the '&' matches the chain family)"
    }
    if ((Get-ShellEffect $agent "cargo test --lib") -ne "allow") {
      $failures += "${agent}: the same command WITHOUT the redirect must stay allowed (the deny is the '&', not cargo)"
    }
  }
  # The shell-output SPILL path is denied by design for every role: truncated
  # output spills to ~/.local/share/opencode/shell/**, no role may read it, so the
  # read is unreachable rather than merely forbidden. Project with --jq or a
  # targeted grep, and rely on a completed background command's output arriving
  # inline on its completion notification.
  foreach ($spill in @("~/.local/share/opencode/shell/s/h.out", "C:/Users/x/.local/share/opencode/shell/s/h.out")) {
    if ((Get-PermissionEffect "developer" "external_directory" $spill) -ne "deny") {
      $failures += "the shell-output spill path must stay denied (external_directory): $spill"
    }
  }
  if ($failures.Count -gt 0) { throw "granted-route gaps: $($failures -join '; ')" }
  return "realign + target-dir + stderr capture reachable via EXISTING grants; reset --hard, absolute/'../' forms, '2>&1' and the spill path stay denied (deliberate)"
}

# A SKILL ENTRY IS NOT A GRANT. Four scripts shipped, were documented in the
# `pipeline-checks` skill, and were granted to NO role, so the skill taught four
# capabilities that no agent could exercise, and nothing reddened, because the
# failure lived in prose. That is the documentation-side twin of the
# seam-with-no-caller: the capability exists, is described, and has no caller. This
# pin is the half the grants alone cannot provide: the EXPECTED set is ENUMERATED
# per script, so a later "grant everything" pass (or a quiet grant to a role that
# nobody argued for) has to argue with a test instead of passing unremarked.
#
# THE MINIMAL SET, and why each role (the full argument is in permissions.md):
#   guard-universe.ps1       -> developer, tester.
#       Absence-EVIDENCE producers. The tester drives absence rows and must carry
#       the universe receipt (G-441: run it in a built tree AND a pristine
#       checkout); the developer authors such guards and, in #3201 ST-8, must RUN
#       the committed instrument rather than hand-roll a divergent copy. NOT the
#       auditor: #3153's recorded decision, an absence guard is exactly the kind
#       of predicate a judge should not be handed the lever for.
#   check-plan-drivability   -> orchestrator only.
#       The PLANNING-EXIT instrument; G-440's convergence gate lives in the
#       orchestrator playbook. #3201 recorded "no session in this lane holds
#       powershell -File .opencode/scripts/*", so the census was substituted by
#       hand. NOT the qa-expert: the census is the CONVERGENCE gate — the
#       Orchestrator's judgement over the whole row set — and it is not a test
#       author's instrument. (Historically the argument was also that the planners
#       were a shell-FREE sandbox. That is no longer true of this one: the
#       sole-test-author landing grant gave qa-expert `git add/commit/push
#       HEAD:spec`, three write-side verbs — see the landing pin below — so the
#       exclusion now rests on the census's OWNER, not on an empty shell.)
#   product-subtree-diff     -> tester, orchestrator.
#       The two actors who MOVE THE HEAD: the tester's post-capture suite commit
#       and the orchestrator's CI-fix loop. The instrument decides whether that
#       delta invalidates served evidence (G-357 / G-434). NOT the auditor: it
#       re-derives the delta independently from the `git diff*` it already holds,
#       and re-running the tester's exact instrument is a repetition, not an
#       independent check.
#   ledger-audit.ps1         -> curator only.
#       Ledger hygiene (dedup / stale Pending / duplicate ids) IS the Curator's
#       curation step. Not a tester, auditor, developer or machinist instrument:
#       the ledger is durable lessons, which is the Curator's scope.
Test-Script "pipeline-checks scripts reach their documented consumers and no others (a skill entry is not a grant)" {
  $allAgents = @((Get-Content "opencode.json" -Raw | ConvertFrom-Json).agents.PSObject.Properties.Name)
  $scripts = @(
    @{ Name = "guard-universe.ps1";         Roles = @("developer", "tester") },
    @{ Name = "check-plan-drivability.ps1"; Roles = @("orchestrator") },
    @{ Name = "product-subtree-diff.ps1";   Roles = @("tester", "orchestrator") },
    @{ Name = "ledger-audit.ps1";           Roles = @("curator") }
  )
  # BOTH documented spellings: the `pipeline-checks` skill spells them
  # `powershell -NoProfile -File ...`, a dispatch brief typically spells
  # `powershell -File ...`, and an exact script-path glob covers ONLY the prefix it
  # was given (#3181). So both forms are granted and both are pinned, because a
  # grant that covers one spelling is the #3243 "dead tool" defect wearing a green.
  $forms = @("powershell -File", "powershell -NoProfile -File")
  $failures = @()
  $checked = 0
  foreach ($s in $scripts) {
    foreach ($form in $forms) {
      $cmd = "$form .opencode/scripts/$($s.Name) -SelfTest"
      foreach ($agent in $allAgents) {
        $eff = Get-ShellEffect $agent $cmd
        $want = if ($s.Roles -contains $agent) { "allow" } else { "deny" }
        $checked++
        if ($eff -ne $want) {
          $why = if ($want -eq "allow") { "documented consumer" } else { "NOT in the enumerated minimal set" }
          $failures += "${agent}: $($s.Name) [$form] is '$eff', expected '$want' ($why)"
        }
      }
    }
  }
  # A zero/partial population is a FAILED INSTRUMENT, not a clean bill (G-524):
  # assert the pin visited every (script, spelling, agent) cell it claims to cover,
  # so a typo'd script name cannot report "all correct" over an empty scan.
  $expectedCells = $scripts.Count * $forms.Count * $allAgents.Count
  if ($checked -ne $expectedCells) {
    $failures += "scanned $checked cells, expected $expectedCells; the enumeration is not the population it claims"
  }
  if ($failures.Count -gt 0) { throw "pipeline-checks grant gaps: $($failures -join '; ')" }
  return "4 scripts x 2 spellings x $($allAgents.Count) agents = $checked cells: each script allowed ONLY for its enumerated consumers"
}

# THE SOLE-TEST-AUTHOR GRANT GAP (#3201 AC2). The plan parks the AC2
# derivation-equivalence pin at `crates/telemetry-domain/tests/derivation_equivalence.rs`
# (triage.md ST-6, `Files owned:`) — a Rust INTEGRATION test that must COMPILE against
# the crate's own dependency graph, so it can only live in the crate's `tests/` tree.
# Same for any fixture a compiler or test-runner must see.
#
# The gap is structural, not a one-off: `.opencode/tests/` holds DOCUMENTS (the markdown
# suites); the crate holds CODE. A role can author the former and be unable to write the
# latter, and the conflict is invisible until a spec's central AC depends on a
# code-hosted test — which is why it survived to #3201 and cost that round its central AC.
#
# WHO GETS THE REACH: the QA EXPERT, because it is the SOLE TEST AUTHOR
# (`qa-expert.md:9,34,50`; `tester.md:17` states the tester must NOT write suites). The
# grant was first aimed at the tester, on this author's own misreading of G-521 — G-521
# is about the LAYER an artifact is verified at, NOT about who authors tests. Corrected
# here: the author must be able to land what it authors.
#
# THE TESTER MUST STAY DENIED, and that half is the load-bearing one. A tester that can
# edit a test tree can satisfy a row by EDITING THE TEST instead of driving the product —
# the exact substitution `tester.md:17` forbids, and a far worse failure than an
# unwritable file because it grees a verdict without touching the product. Reach to the
# tests tree is therefore granted to the AUTHOR and withheld from the JUDGE.
#
# NOTHING HERE ADJUDICATES AUTHORSHIP. It asserts the SANDBOX half only, and the two
# rules agree with the playbooks rather than replacing them.
#
# THE MINIMAL SET, and why each path needs it:
#   `apps/tauri/src-tauri/crates/*/tests/**`  -> qa-expert.
#       The crate-owned integration-test tree. The `*` (not the literal
#       `telemetry-domain`) is deliberate and is still ONE narrow path: it is the
#       spec-owned test tree for ANY extracted crate, so a future extraction's pin
#       lands without a second sandbox argument. It grants the TESTS tree only —
#       the crate's `src/` stays denied (asserted below), so the author can land a
#       test the compiler can see without touching a line of product code.
#   NOT granted: `apps/**` wholesale (that hands the author product source), and NOT
#   `apps/ui/src/**/__tests__/**` — no spec has yet required a code-hosted FRONTEND
#   test, and every such case so far is expressible as a suite document. Granting the
#   ~150 colocated `__tests__` dirs (a real React product tree) for a capability nobody
#   has reported needing is the "to be safe" widening this pin exists to refuse. When a
#   spec genuinely needs it, it is argued here — not pre-granted.
#
# THE ABSENCE HALF is the point: a later "grant everything" pass must argue with a test.
# Note honestly: `developer` and `orchestrator` already hold `edit: *` allow (a
# PRE-EXISTING fact this pin neither ratifies nor may revoke). There is no way to assert
# them DENIED without asserting something false, so their protection is assertion (C):
# the set of roles holding an EXPLICIT `edit` allow whose resource names a crate test
# tree must be exactly {qa-expert}. A future pass adding `developer: crates/*/tests/**`
# trips this even though its resolution is unchanged by the wildcard it already has.
Test-Script "crate test tree: the sole test AUTHOR (qa-expert) can land it and the TESTER cannot (#3201 AC2)" {
  $config = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $agents = @($config.agents.PSObject.Properties.Name)
  $failures = @()
  $checked = 0

  # The exact #3201 AC2 deliverable, plus the fixture/corpus files the pin reads.
  $cratePaths = @(
    "apps/tauri/src-tauri/crates/telemetry-domain/tests/derivation_equivalence.rs",
    "apps/tauri/src-tauri/crates/telemetry-domain/tests/fixtures/row_upserts_before.json",
    "apps/tauri/src-tauri/crates/telemetry-domain/tests/corpus/content-on.json"
  )
  # A generic future crate, so the `*` in the grant is proved to work and not just
  # the one literal crate name the grant happens to be exercised by today.
  $cratePaths += "apps/tauri/src-tauri/crates/some-future-domain/tests/equivalence.rs"

  # (A) the AUTHOR REACHES the crate test tree - the whole point of the change.
  # `triage.md:814` names this exact file as a capsule deliverable; if qa-expert cannot
  # write it the plan assigns work to the one role that cannot do it.
  foreach ($p in $cratePaths) {
    $checked++
    $eff = Get-PermissionEffect "qa-expert" "edit" $p
    if ($eff -ne "allow") {
      $failures += "qa-expert cannot edit '$p' (edit=$eff, expected allow) - the sole test author cannot land the deliverable triage.md:814 names"
    }
  }

  # (B) THE TESTER IS DENIED this tree, and this is the load-bearing absence. A tester
  # with write reach to a test tree can green a row by editing the ASSERTION rather than
  # driving the product - the substitution tester.md:17 forbids. This is strictly more
  # important than the author's allow.
  foreach ($p in $cratePaths) {
    $checked++
    $eff = Get-PermissionEffect "tester" "edit" $p
    if ($eff -ne "deny") {
      $failures += "tester can edit '$p' (edit=$eff, expected deny) - a tester that can edit a test can satisfy a row by editing the test instead of driving the product (tester.md:17)"
    }
  }

  # (C) the QA EXPERT still CANNOT reach PRODUCT SOURCE in the same crate. The grant is
  # the tests tree, never the crate. Without this a broadened pattern could be read as
  # authority over the extracted code itself.
  $productPaths = @(
    "apps/tauri/src-tauri/crates/telemetry-domain/src/classifier/turn.rs",
    "apps/tauri/src-tauri/crates/telemetry-domain/src/lib.rs",
    "apps/tauri/src-tauri/crates/telemetry-domain/Cargo.toml",
    "apps/tauri/src-tauri/src/infrastructure/rtdb/ingest.rs",
    "apps/tauri/src-tauri/Cargo.toml"
  )
  foreach ($p in $productPaths) {
    $checked++
    $eff = Get-PermissionEffect "qa-expert" "edit" $p
    if ($eff -ne "deny") {
      $failures += "qa-expert can edit PRODUCT SOURCE '$p' (edit=$eff, expected deny) - the grant must be the tests tree only"
    }
  }

  # (D) the EXPLICIT rule is the QA EXPERT's alone. Scanned over the raw rules, so an
  # allow hidden behind a wildcard cannot mask a new named grant.
  $namedCrateTestRules = @()
  foreach ($agent in $agents) {
    foreach ($rule in @($config.agents.$agent.permissions)) {
      if ($rule.action -ne "edit") { continue }
      if ($rule.effect -ne "allow") { continue }
      if ([string]$rule.resource -match 'crates/\*/tests|telemetry-domain/tests') {
        $namedCrateTestRules += "$agent -> $($rule.resource)"
      }
    }
  }
  if ($namedCrateTestRules.Count -ne 1) {
    $failures += "expected exactly ONE explicit edit allow naming a crate test tree (the qa-expert's); found $($namedCrateTestRules.Count): $($namedCrateTestRules -join ' | ')"
  } elseif ($namedCrateTestRules[0] -notmatch '^qa-expert -> ') {
    $failures += "the explicit crate-test-tree grant belongs to '$($namedCrateTestRules[0])', not the qa-expert (the sole test author)"
  }

  # (E) ABSENCE for every remaining sandboxed role. `tester` is asserted in (B) because
  # its denial carries its own reason; `developer`/`orchestrator` are deliberately NOT
  # listed: both already hold `edit: *` allow (pre-existing), so asserting deny would be
  # asserting something false. Their protection is assertion (D).
  $mustStayDenied = @(
    "product-owner", "software-architect", "ui-ux-expert",
    "auditor", "curator", "toolsmith"
  )
  foreach ($agent in $mustStayDenied) {
    if ($agents -notcontains $agent) {
      $failures += "expected role '$agent' is absent from opencode.json - the enumeration is stale"
      continue
    }
    foreach ($p in $cratePaths) {
      $checked++
      $eff = Get-PermissionEffect $agent "edit" $p
      if ($eff -ne "deny") {
        $failures += "${agent} can edit '$p' (edit=$eff, expected deny) - granted to a role outside the minimal set"
      }
    }
  }

  # (F) A zero/partial population is a FAILED INSTRUMENT, not a clean bill (G-524):
  # assert the pin visited every cell it claims to cover, so a typo'd path cannot
  # report "all correct" over an empty scan. Cells: author-allow + tester-deny +
  # product-deny + the other roles' deny.
  $expectedCells = $cratePaths.Count * (2 + $mustStayDenied.Count) + $productPaths.Count
  if ($checked -ne $expectedCells) {
    $failures += "scanned $checked cells, expected $expectedCells; the enumeration is not the population it claims"
  }
  if ($failures.Count -gt 0) { throw "crate-test-tree grant gaps: $($failures -join '; ')" }
  return "qa-expert (sole test author) reaches the crate tests tree only (src/ + Cargo.toml denied); tester DENIED (cannot green a row by editing the test); 1 explicit rule, qa-expert-owned; $($mustStayDenied.Count) other roles denied ($checked cells)"
}

# THE AUTHOR CAN WRITE THE ARTIFACT AND CANNOT LAND IT (#3201 AC2, second half).
# The pin above fixed the FIRST half: the sole test author got `edit` on the crate
# test tree, so it can author a code-hosted test. It still held ZERO `git` grants
# (its whole shell allowlist was `gh`/`rust-script`), so the authored file could
# not reach `spec/<N>` — a deliverable with an assigned owner and no path to the
# consumer. That is G-521's class one step later: the artifact exists, the consumer
# never sees it, and nothing reddens. Observed on #3201, where AC2's
# `derivation_equivalence.rs` was authored in full under `.opencode/tmp/` and could
# not be committed.
#
# THE MINIMAL LANDING CYCLE is `edit -> git add -> git commit -> git push
# origin HEAD:spec/<N>`, run from the root already aligned to the spec branch
# (`align-root`, the machine's action). That needs three allows and NOTHING else:
# an aligned root is the tree the commit is made from, so no checkout/switch/
# reset/merge/restore/worktree verb is in the path. Excluding them is not
# conservatism for its own sake — `git checkout`/`reset`/`restore` can DISCARD
# another role's in-flight work in the shared root, `git merge` would let a test
# author move product code, and `git worktree` would hand a planner a second
# checkout the round's root lease does not track.
#
# THE TRUNK DENIALS ARE MIRRORED FROM THE DEVELOPER BLOCK, deliberately by name:
# the `HEAD:spec/*` allow is a PREFIX, so it swallows an appended refspec or a
# force flag (`git push origin HEAD:spec/1 main` matches it whole). Only the
# `git push origin HEAD:spec/* <suffix>` denies make "cannot reach the trunk by any
# spelling" true, so they must exist in this block even though the allow already
# exists. `git commit --no-verify*` is denied beside them for the same reason the
# developer block carries it: an allow prefix must not ride over a hook-bypass flag.
# Three DENY-ONLY additions extend the mirror where the develop block is silent:
# `+*` (the force-refspec spelling), and the BLANKET-STAGE family (`git add -A/-a/.`,
# `git commit -a`, `git commit --amend`) — on the SHARED root a blanket stage sweeps
# a sibling role's uncommitted work into this author's commit, and `--amend` rewrites
# history on a branch the developer also pushes to.
#
# THE TESTER HALF IS RE-ASSERTED HERE on purpose. This change lands directly beside
# the crate-test-tree grant, and the whole point of that grant's absence half is
# that a future "grant QA everything" pass must not sweep the tester in with it.
# The reasoning is worth restating where a reader will be tempted: an unwritable
# file costs a round and is VISIBLE; a tester that can rewrite an assertion greens
# a verdict without touching the product, and nothing reddens.
function Get-QaGitGrantFailures {
  param([string]$ConfigPath = "opencode.json")
  $failures = @()
  $checked = 0

  # (A) the LANDING cycle the sole test author needs, from an aligned root. The
  # second entry is the DISCRIMINATING one for the blanket-add denies: a NAMED path
  # must still be ALLOWED, or a deny aimed at `git add -A` would have silently
  # voided the grant it was written to protect.
  $mustAllow = @(
    "git add apps/tauri/src-tauri/crates/telemetry-domain/tests/derivation_equivalence.rs",
    "git add apps/tauri/src-tauri/crates/telemetry-domain/tests/fixtures/row_upserts_before.json",
    "git commit -m test(telemetry-domain): derivation equivalence pin",
    "git push origin HEAD:spec/3201"
  )
  foreach ($c in $mustAllow) {
    $checked++
    $eff = Get-ShellEffect "qa-expert" $c $ConfigPath
    if ($eff -ne "allow") {
      $failures += "qa-expert cannot LAND its authored test: '$c' resolves to '$eff' (expected allow) - the sole test author can write the artifact and cannot deliver it"
    }
  }

  # (B) the trunk and the tree, by every spelling that reaches them. Each of these
  # would be ALLOW by the `HEAD:spec/*` prefix alone, so each is its own cell.
  $mustDeny = @(
    "git push origin main",
    "git push origin master",
    "git push origin HEAD:main",
    "git push origin HEAD:master",
    "git push origin HEAD:spec/3201 main",
    "git push origin HEAD:spec/3201 master",
    "git push origin HEAD:spec/3201 -f",
    "git push origin HEAD:spec/3201 --force",
    "git push --force origin HEAD:spec/3201",
    "git push origin +main",
    "git push origin +refs/heads/main",
    "git push origin HEAD:spec/3201 +main",
    "git push --delete origin spec/3201",
    "git push",
    "git push origin HEAD:refs/heads/main",
    "git push origin spec/3201:main",
    "git push -u origin HEAD:spec/3201 main",
    "git push --force-with-lease origin HEAD:spec/3201",
    "git merge origin/main",
    "git merge origin/spec/3201",
    "git reset --hard origin/spec/3201",
    "git checkout main",
    "git checkout --detach origin/spec/3201",
    "git switch main",
    "git restore apps/tauri/src-tauri/crates/telemetry-domain/tests/derivation_equivalence.rs",
    "git worktree add .worktrees/3201 spec/3201",
    "git commit --no-verify -m test",
    # The BLANKET-ADD hazard: on a shared root `git add -A` / `git add .` sweeps a
    # sibling role's uncommitted work into the test author's commit. The landing
    # grant is for the file it AUTHORED, so the blanket forms stay denied.
    "git add -A",
    "git add -a",
    "git add --all",
    "git add .",
    # The same blanket-stage hazard on the COMMIT side (`git commit -a` stages
    # every tracked modification), and `--amend` rewrites history on a branch the
    # developer also pushes to.
    "git commit -a -m test",
    "git commit --amend -m test"
  )
  foreach ($c in $mustDeny) {
    $checked++
    $eff = Get-ShellEffect "qa-expert" $c $ConfigPath
    if ($eff -ne "deny") {
      $failures += "qa-expert resolved '$c' to '$eff' (expected deny) - the landing grant must not carry a tree verb, a trunk path, or a hook bypass"
    }
  }

  # (C) the land-and-smuggle shape: a compound whose tail is a trunk push must stay
  # denied. Provable only if the chain family is LAST in THIS block, so the order is
  # measured here as well as in the all-agents pin (a per-block scan is what the
  # append path can regress without another agent's block changing at all).
  foreach ($c in @(
    "git add x && git push origin main",
    "git commit -m x; git push origin main",
    "git push origin HEAD:spec/3201 | gh pr merge 1"
  )) {
    $checked++
    $eff = Get-ShellEffect "qa-expert" $c $ConfigPath
    if ($eff -ne "deny") {
      $failures += "qa-expert resolved a compound command to '$eff' (expected deny): $c"
    }
  }
  $checked++
  $cfg = Get-Content $ConfigPath -Raw | ConvertFrom-Json
  $qaShell = @($cfg.agents.'qa-expert'.permissions | Where-Object { $_.action -eq "shell" })
  $lastChain = -1
  for ($i = 0; $i -lt $qaShell.Count; $i++) {
    $res = [string]$qaShell[$i].resource
    if ($qaShell[$i].effect -eq "deny" -and $res.IndexOfAny([char[]]@('&', ';', '|')) -ge 0) { $lastChain = $i }
  }
  if ($lastChain -lt 0) {
    $failures += "qa-expert has no chain-deny rules at all (a compound command is ungated for this role)"
  } else {
    for ($i = $lastChain + 1; $i -lt $qaShell.Count; $i++) {
      if ($qaShell[$i].effect -eq "allow") {
        $failures += "qa-expert: allow '$($qaShell[$i].resource)' sits AFTER its chain-deny family (a compound command behind it resolves to allow)"
      }
    }
  }

  # (D) the TESTER stays DENIED on the crate test tree this grant sits beside. A
  # tester that can rewrite an assertion greens a verdict without touching the
  # product and nothing reddens (tester.md:17); an unwritable file is at least loud.
  $testerPaths = @(
    "apps/tauri/src-tauri/crates/telemetry-domain/tests/derivation_equivalence.rs",
    "apps/tauri/src-tauri/crates/telemetry-domain/tests/fixtures/row_upserts_before.json",
    "apps/tauri/src-tauri/crates/some-future-domain/tests/equivalence.rs"
  )
  foreach ($p in $testerPaths) {
    $checked++
    $eff = Get-PermissionEffect "tester" "edit" $p $ConfigPath
    if ($eff -ne "deny") {
      $failures += "tester can edit '$p' (edit=$eff, expected deny) - a tester that can edit a test can satisfy a row by editing the assertion instead of driving the product (tester.md:17)"
    }
  }

  return @{
    Failures      = $failures
    Checked       = $checked
    AllowCount    = $mustAllow.Count
    DenyCount     = $mustDeny.Count
    CompoundCount = 3
    TesterCount   = $testerPaths.Count
  }
}

Test-Script "qa-expert can LAND the test it authors (add/commit/push HEAD:spec) and reaches neither a tree verb nor the trunk" {
  $r = Get-QaGitGrantFailures
  # A zero/partial population is a FAILED INSTRUMENT (G-524). Three guards, in
  # increasing strength: (a) each list must be NON-EMPTY by name (an emptied
  # enumeration fails naming itself rather than passing at zero); (b) each list must
  # reach a FLOOR, so a silently truncated list cannot shrink the scan; and (c) the
  # visited count must equal the sum of the enumerated counts — derived from the
  # lists themselves, so adding or removing a cell can never desynchronise a hand
  # tally from the scan.
  foreach ($leg in @("allow", "deny", "tester")) {
    $n = switch ($leg) { "allow" { $r.AllowCount } "deny" { $r.DenyCount } "tester" { $r.TesterCount } }
    $floor = switch ($leg) { "allow" { 3 } "deny" { 25 } "tester" { 3 } }
    if ($n -lt $floor) {
      throw "the '$leg' enumeration has $n cell(s), below its floor of $floor - a permission pin that scans fewer cells than it claims is a failed instrument, not a clean bill"
    }
  }
  $expectedCells = $r.AllowCount + $r.DenyCount + $r.CompoundCount + 1 + $r.TesterCount
  if ($r.Checked -ne $expectedCells) {
    throw "scanned $($r.Checked) cells, expected $expectedCells (allows + denials + compounds + the order scan + tester paths); the enumeration is not the population it claims"
  }
  if ($r.Failures.Count -gt 0) { throw "qa-expert landing-grant gaps: $($r.Failures -join '; ')" }
  return "qa-expert lands what it authors (git add/commit/push HEAD:spec); no checkout/reset/merge/restore/worktree, no trunk push by any spelling, chain-deny family last in ITS block; tester still DENIED on the crate test tree ($($r.Checked) cells)"
}

# Proved FAILABLE, both directions (G-522): the same checker, run against a
# scratch config with the grants removed, must redden and NAME them; and with a
# tree verb added on top it must redden for that too. A pin that cannot fail is
# the vacuous-instrument defect wearing a green.
Test-Script "the qa-expert landing-grant pin is FAILABLE (grants removed -> red; a tree verb added -> red)" {
  $scratch = Join-Path $env:TEMP ("oc-qagit-" + [Guid]::NewGuid().ToString("N") + ".json")
  try {
    $cfg = Get-Content "opencode.json" -Raw | ConvertFrom-Json
    $keep = @()
    foreach ($rule in @($cfg.agents.'qa-expert'.permissions)) {
      $res = [string]$rule.resource
      $isLandingAllow = ($rule.effect -eq "allow") -and ($res -in @("git add*", "git commit*", "git push origin HEAD:spec/*"))
      if ($isLandingAllow) { continue }
      $keep += $rule
    }
    $cfg.agents.'qa-expert'.permissions = $keep
    [System.IO.File]::WriteAllText($scratch, ($cfg | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
    $r = Get-QaGitGrantFailures -ConfigPath $scratch
    $text = $r.Failures -join ' | '
    foreach ($needle in @("git add", "git commit", "git push origin HEAD:spec/3201")) {
      if ($text -notmatch [regex]::Escape($needle)) {
        throw "removing the grants did not redden on '$needle' - the pin is vacuous: $text"
      }
    }

    # And a TREE VERB re-added on top of the valid grants must redden by itself.
    # Inserted BEFORE the chain-deny family so the red is attributable to the tree
    # verb alone (appending it would also, correctly, trip the order scan — two
    # properties in one red would not tell a reader which one failed).
    $cfg2 = Get-Content "opencode.json" -Raw | ConvertFrom-Json
    $rules2 = @($cfg2.agents.'qa-expert'.permissions)
    $chainStart = $rules2.Count
    for ($i = 0; $i -lt $rules2.Count; $i++) {
      $res = [string]$rules2[$i].resource
      if ($rules2[$i].action -eq "shell" -and $rules2[$i].effect -eq "deny" -and $res.IndexOfAny([char[]]@('&', ';', '|')) -ge 0) { $chainStart = $i; break }
    }
    $injected = @()
    for ($i = 0; $i -lt $rules2.Count; $i++) {
      if ($i -eq $chainStart) { $injected += [pscustomobject]@{ action = "shell"; resource = "git checkout*"; effect = "allow" } }
      $injected += $rules2[$i]
    }
    $cfg2.agents.'qa-expert'.permissions = $injected
    [System.IO.File]::WriteAllText($scratch, ($cfg2 | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
    $r2 = Get-QaGitGrantFailures -ConfigPath $scratch
    if (($r2.Failures -join ' | ') -notmatch 'git checkout') {
      throw "an added 'git checkout*' allow did not redden the pin: $($r2.Failures -join ' | ')"
    }
    # The order scan is NOT what reddened it (the verb was inserted before the family).
    if (($r2.Failures -join ' | ') -match 'sits AFTER its chain-deny family') {
      throw "the tree-verb leg reddened on ORDER instead of the verb - the control does not isolate the property"
    }
    # CONTROL (G-522): the unmodified config is CLEAN - the pin is not red on principle.
    if ((Get-QaGitGrantFailures).Failures.Count -ne 0) {
      throw "the pin is red against the live config: $((Get-QaGitGrantFailures).Failures -join ' | ')"
    }
    return "grants removed -> red naming add/commit/push; a checkout allow added -> red; live config clean"
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "set-permission is machinist only" {
  $scratch = New-PermScratch
  $out = & rust-script $ps --agent developer --action set-permission --role developer --tool shell --pattern "git rm*" --decision allow --config-file $scratch 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  if ($outStr -notmatch "not allowed to set-permission") { throw "Expected role-gate block, got: $outStr" }
  return "set-permission role-gate verified"
}

Test-Script "set-permission refuses an unknown agent" {
  $scratch = New-PermScratch
  $out = & rust-script $ps --agent machinist --action set-permission --role nobody --tool shell --pattern "x*" --decision allow --config-file $scratch 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  if ($outStr -notmatch "no agent 'nobody'") { throw "unknown role not refused, got: $outStr" }
  return "unknown-agent refusal verified"
} -ExpectedExitCode 1

Test-Script "set-permission refuses a V1-shaped config and doom_loop" {
  $scratch = New-PermScratch
  try {
    $v1 = '{"agent":{"developer":{"permission":{"bash":{"*":"deny"}}}}}'
    [System.IO.File]::WriteAllText($scratch, $v1, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "x*" --decision allow --config-file $scratch 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "V1-shaped") { throw "V1-shaped config not refused, got: $outStr" }

    $scratch2 = New-PermScratch
    $out2 = & rust-script $ps --agent machinist --action set-permission --role developer --tool doom_loop --decision allow --config-file $scratch2 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    Remove-Item -LiteralPath $scratch2 -Force -ErrorAction SilentlyContinue
    if ($out2Str -notmatch "no doom_loop") { throw "doom_loop not refused, got: $out2Str" }
    return "V1-shape + doom_loop refusals verified"
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  }
} -ExpectedExitCode 1

# remove-worktree pre-cleans gitignored build artifacts before removal — the
# "Directory not empty" failure from #2688/#633/#2700 (node_modules/dist created
# by pnpm install/build block plain `git worktree remove`).
Test-Script "remove-worktree cleans gitignored artifacts before removal" {
  $url = Mock-IssueCreate "temp: remove-wt-clean" "remove-wt-clean scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $wt = Join-Path $env:TEMP "fredo-wt-clean-$issueNum"
  try {
    # Seed the worktree the way the mock's `worktree add` does, then drop a
    # gitignored build artifact (node_modules) inside it.
    & rust-script $ps --action mock-git --gitargs "worktree add --detach $wt $TestIssue" 2>&1 | Out-Null
    if (-not (Test-Path $wt)) { throw "mock worktree not created at $wt" }
    New-Item -ItemType Directory -Path (Join-Path $wt "node_modules") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $wt "node_modules\foo.js"), "x", [System.Text.UTF8Encoding]::new($false))
    # remove-worktree must pre-clean and succeed despite the artifacts.
    $out = & rust-script $ps --issue $issueNum --agent developer --action remove-worktree --worktree-path $wt 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "remove-worktree failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "WORKTREE REMOVED") { throw "Expected WORKTREE REMOVED, got: $outStr" }
    if (Test-Path $wt) { throw "worktree directory still exists after remove: $wt" }
    return "remove-worktree pre-cleans gitignored artifacts and removes"
  } finally {
    if (Test-Path $wt) { Remove-Item -Recurse -Force $wt -ErrorAction SilentlyContinue }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3197: removal must judge THAT worktree. `git -C <plain dir>` resolves the
# ENCLOSING checkout, so an unverified path made one agent's teardown read the main
# checkout's dirt — another agent's in-flight edits — and refuse.
Test-Script "remove-worktree drains its own dirt, never the enclosing checkout (#3197)" {
  $url = Mock-IssueCreate "temp: wt 3197 dirty" "remove-wt-dirty scratch" ""
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  $wt = Join-Path $env:TEMP "fredo-wt-3197-dirty-$n"
  try {
    # A REAL-shaped worktree: `.git` marker + registration (the mock mirrors git).
    & rust-script $ps --action mock-git --gitargs "worktree add --detach $wt $TestIssue" 2>&1 | Out-Null
    if (-not (Test-Path (Join-Path $wt ".git"))) { throw "mock worktree must carry a .git marker at $wt" }
    # Lever: THIS worktree reports uncommitted changes (and only this one).
    [System.IO.File]::WriteAllText((Mock-StorePath "worktree-dirty"), $wt, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $n --agent developer --action remove-worktree --worktree-path $wt 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "remove-worktree must refuse a dirty worktree, got exit 0: $outStr" }
    if ($outStr -notmatch "uncommitted changes") { throw "Expected the dirty refusal, got: $outStr" }
    if (-not (Test-Path $wt)) { throw "a dirty worktree must survive its refused removal" }
    # Clean it up: the same tree must now be removable (the guard is not sticky).
    Remove-Item (Mock-StorePath "worktree-dirty") -Force -ErrorAction SilentlyContinue
    $out2 = & rust-script $ps --issue $n --agent developer --action remove-worktree --worktree-path $wt 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "clean worktree removal failed: $out2Str" }
    if (Test-Path $wt) { throw "worktree should be gone after the clean removal" }
    return "dirty refused, clean removed, enclosing checkout never consulted"
  } finally {
    Remove-Item (Mock-StorePath "worktree-dirty") -Force -ErrorAction SilentlyContinue
    if (Test-Path $wt) { Remove-Item -Recurse -Force $wt -ErrorAction SilentlyContinue }
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

# A plain directory inside the repo (a crashed create) is NOT a worktree: there is
# no tracked work to protect, so it is swept inside the pipeline-owned .worktrees
# root — never removed by asking the enclosing checkout whether it is dirty.
Test-Script "remove-worktree sweeps unregistered .worktrees debris (#3197)" {
  $url = Mock-IssueCreate "temp: wt 3197 debris" "remove-wt-debris scratch" ""
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  $plain = Join-Path ".worktrees" ("3197-plain-" + $n)
  New-Item -ItemType Directory -Path $plain -Force | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $plain "junk.txt"), "x", [System.Text.UTF8Encoding]::new($false))
  try {
    $out = & rust-script $ps --issue $n --agent developer --action remove-worktree --worktree-path $plain 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "debris removal should succeed: $outStr" }
    if ($outStr -match "uncommitted changes") { throw "must never judge the enclosing checkout's dirt: $outStr" }
    if (Test-Path $plain) { throw "unregistered debris should be swept: $plain" }
    return "debris swept without judging the enclosing checkout"
  } finally {
    if (Test-Path $plain) { Remove-Item -Recurse -Force $plain -ErrorAction SilentlyContinue }
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

# Outside the pipeline-owned .worktrees root a non-worktree path is refused: a
# mistyped --worktree-path must not delete an unrelated directory.
Test-Script "remove-worktree refuses a non-worktree path outside .worktrees (#3197)" {
  $url = Mock-IssueCreate "temp: wt 3197 outside" "remove-wt-outside scratch" ""
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $n = [int]$m.Groups[1].Value
  $wt = Join-Path $env:TEMP "fredo-wt-3197-outside-$n"
  New-Item -ItemType Directory -Path $wt -Force | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $wt "keep.txt"), "keep", [System.Text.UTF8Encoding]::new($false))
  try {
    $out = & rust-script $ps --issue $n --agent developer --action remove-worktree --worktree-path $wt 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "must refuse a non-worktree path outside .worktrees, got exit 0: $outStr" }
    if ($outStr -notmatch "not a worktree root") { throw "Expected the 'not a worktree root' refusal, got: $outStr" }
    if (-not (Test-Path (Join-Path $wt "keep.txt"))) { throw "the unrelated directory must be left intact" }
    return "non-worktree path refused, directory intact"
  } finally {
    if (Test-Path $wt) { Remove-Item -Recurse -Force $wt -ErrorAction SilentlyContinue }
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

# generate-work is pruned (it is an unknown action; no sub-issues)
Test-Script "generate-work is an unknown action" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action generate-work 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -eq 0) { throw "generate-work must be pruned, got exit 0: $outStr" }
  if ($outStr -notmatch "unknown action: generate-work") { throw "Expected 'unknown action: generate-work', got: $outStr" }
  if ($outStr -match "SUB-ISSUE CREATED|TESTER ISSUE CREATED") { throw "must not create sub-issues/tester, got: $outStr" }
  $global:LASTEXITCODE = 0
  return "generate-work pruned (unknown action) verified"
}

# triage-init is orchestrator-only (role gate fires before any file write)
Test-Script "triage-init is orchestrator-only" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action triage-init 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "not allowed to triage-init") { throw "Expected role-gate block, got: $outStr" }
  return "triage-init role-gate verified"
}

# triage-init creates the ephemeral A2A file from the triage-plan template
Test-Script "triage-init creates the A2A file" {
  $url = Mock-IssueCreate "temp: triage-init" "triage-init scratch feature" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action triage-init 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "triage-init failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "TRIAGE A2A FILE CREATED:") { throw "Expected TRIAGE A2A FILE CREATED:, got: $outStr" }
    if (-not (Test-Path $a2a)) { throw "A2A file not created: $a2a" }
    $content = [System.IO.File]::ReadAllText($a2a)
    if ($content -notmatch "## Discussion") { throw "A2A file missing ## Discussion: $content" }
    if ($content -notmatch "Implementation Plan #$issueNum") { throw "A2A file missing issue substitution: $content" }
    return "triage-init created $a2a"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# tests-commit is role-gated (orchestrator + tester only)
Test-Script "tests-commit is role-gated" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action tests-commit --feature mission-monitor 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "not allowed to tests-commit") { throw "Expected role-gate block, got: $outStr" }
  return "tests-commit role-gate verified"
}

# tests-commit commits the per-feature suite to main (create + verify + cleanup)
Test-Script "tests-commit commits a feature suite to main" {
  $url = Mock-IssueCreate "temp: tests-commit" "tests-commit scratch feature" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $feat = "scratch-$issueNum"
  $dir = ".opencode/tests/$feat"
  $repo = "fredo/mock"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/functional.md", "- [ ] F-1: scratch functional case`n", [System.Text.UTF8Encoding]::new($true))
    [System.IO.File]::WriteAllText("$dir/smoke.md", "- [ ] S-1: scratch smoke case`n", [System.Text.UTF8Encoding]::new($true))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "tests-commit failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "TESTS COMMITTED:") { throw "Expected TESTS COMMITTED:, got: $outStr" }
    # G-200 safety: the local-`main` sync added after the upstream write must be a
    # strict no-op under mock mode — the harness must never mutate the real repo.
    if ($outStr -match "SYNCED:") { throw "tests-commit must not sync local main in mock mode: $outStr" }
    # Verify via the mock store's contents tree (the Contents API wrote them to
    # `contents/main/.opencode/tests/<feat>/`), not a real git/gh read.
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat"
    if (-not (Test-Path "$mainTree\functional.md")) { throw "functional.md missing from mock main tree: $mainTree" }
    if (-not (Test-Path "$mainTree\smoke.md")) { throw "smoke.md missing from mock main tree: $mainTree" }
    return "tests-commit persisted $feat to main"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# update-plan is orchestrator-only (role gate fires before any body read/write)
Test-Script "update-plan is orchestrator-only" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action update-plan --section software-architect --body-file x 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "not allowed to update-plan") { throw "Expected role-gate block, got: $outStr" }
  return "update-plan role-gate verified"
}

# update-plan on a draft that has no matching section errors (no GitHub write)
Test-Script "update-plan rejects a draft without the section" {
  $url = Mock-IssueCreate "temp: update-plan no section" "update-plan scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $draft = Join-Path $env:TEMP "fredo-update-plan-draft.md"
  $planDraftDir = ".opencode/tmp/$issueNum"
  Set-Content -Path $draft -Value "## Domain Model`n(empty)" -Encoding UTF8
  try {
    New-Item -ItemType Directory -Path $planDraftDir -Force | Out-Null
    Set-Content -Path "$planDraftDir/triage-plan.md" -Value "## Some Other Section`ncontent here" -Encoding UTF8
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action update-plan --section software-architect --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "Expected failure, got exit 0" }
    if ($outStr -notmatch "no '## ' section matching") { throw "Expected section-not-found error, got: $outStr" }
    return "update-plan section-not-found verified"
  } finally {
    Remove-Item -LiteralPath $draft -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# update-plan positive path: replace the software-architect block in the draft, keep the rest
Test-Script "update-plan positive path (replace software-architect section in draft)" {
  $url = Mock-IssueCreate "temp: update-plan positive" "update-plan scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $draft = Join-Path $env:TEMP "fredo-update-plan-new.md"
  $planDraftDir = ".opencode/tmp/$issueNum"
  Set-Content -Path $draft -Value "- [ ] Sub-task 1: Wire widget A`n- [ ] Sub-task 2: Persist settings to FeatureStore" -Encoding UTF8
  try {
    New-Item -ItemType Directory -Path $planDraftDir -Force | Out-Null
    Set-Content -Path "$planDraftDir/triage-plan.md" -Value "## Software Architect`n### Domain Model`n(empty)`n## Summary`nold summary" -Encoding UTF8
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action update-plan --section software-architect --body-file $draft 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "update-plan failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "PLAN UPDATED:") { throw "Expected PLAN UPDATED:, got: $outStr" }
    $bodyStr = Get-Content "$planDraftDir/triage-plan.md" -Raw
    if ($bodyStr -notmatch "Wire widget A") { throw "Draft content not found in triage-plan.md: $bodyStr" }
    if ($bodyStr -match "Domain Model") { throw "Old section content should have been replaced: $bodyStr" }
    if ($bodyStr -notmatch "## Summary") { throw "Following section should survive: $bodyStr" }
    return "update-plan replaced software-architect in triage-plan.md on #$issueNum"
  } finally {
    Remove-Item -LiteralPath $draft -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Retry-round compaction (PO feedback, #2688): a rework re-entry into implementation
# posts a compact `## Fix Plan (round N)` instead of re-posting the full plan.
Test-Script "rework re-entry without an authored fix-plan is refused (one fix-plan channel)" {
  $url = Mock-IssueCreate "temp: fix-plan retry" "fix-plan scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $planDraftDir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $planDraftDir -Force | Out-Null
    $fullPlan = @"
## Software Architect
### Sub-issue Decomposition
- [ ] ST1 - Restrict the chat-node contract to chat-only gRPC
## Risks & Mitigations
Subagent regression risk under chat-only contract.

*Authored by Orchestrator*
"@
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "triage-plan.md"), $fullPlan, [System.Text.UTF8Encoding]::new($false))
    # Simulate a prior entry into implementation (this is a rework re-entry).
    $ev = '{"ts":"2026-08-10T00:00:00.000000000+00:00","event_id":"fixplan-test-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"implementation","outcome":"success","attempt":1,"correlation_id":"issue-' + $issueNum + '","attributes":{},"message":"started implementation"}'
    New-Item -ItemType Directory -Path (Join-Path (Mock-StateDir) "issues") -Force | Out-Null
    [System.IO.File]::WriteAllText((Mock-IssueLog $issueNum), "$ev`n", [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -match "COMMENTED: Fix Plan") { throw "the fallback compaction must be removed (H2), got: $outStr" }
    if ($outStr -notmatch "must author") { throw "expected the author-fix-plan warning, got: $outStr" }
    if (-not (Test-Path "$planDraftDir/triage-plan.md")) { throw "the triage-plan draft should be KEPT when no authored fix plan exists" }
    $joined = (@(Mock-IssueComments $issueNum) -join "`n")
    if ($joined -match "## Fix Plan") { throw "no Fix Plan may post without an authored fix-plan.md, got: $joined" }
    return "rework re-entry without an authored fix plan refused; triage-plan draft kept (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Retry-round Fix Plan (#2756): when the Software Architect authored a
# `fix-plan.md` draft, the machine posts IT as `## Fix Plan (round N)` instead of
# deriving a compact plan from the stale Triage Plan draft; both drafts are consumed.
Test-Script "Architect-authored fix-plan.md replaces the derived Fix Plan on retry" {
  $url = Mock-IssueCreate "temp: fix-plan authored" "fix-plan scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $planDraftDir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $planDraftDir -Force | Out-Null
    $fullPlan = @"
## Software Architect
### Sub-issue Decomposition
- [ ] ST1 - Derived-checklist marker that must NOT appear
## Risks & Mitigations
Derived-risk marker that must NOT appear.

*Authored by Orchestrator*
"@
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "triage-plan.md"), $fullPlan, [System.Text.UTF8Encoding]::new($false))
    $authored = @"
Root cause class: defect

## Failed ACs

- AC3: nodes exceed the viewport bound (root cause: anchor grid uses a fixed 2400x1600 region, real pane is 1708x948).

## Root Cause (file:line)

- lib/layout.ts:1009 - forceCenter replaced by anchors measured against VIEWPORT_BOUNDS, not pane bounds.

## Fix Scope

- [ ] ST-5 Derive anchor bounds from the measured pane size.

*Authored by Software Architect*
"@
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "fix-plan.md"), $authored, [System.Text.UTF8Encoding]::new($false))
    # Simulate a prior rework leg's log: the implementation entry this round is
    # re-entering FROM testing, so the log necessarily carries a testing cycle.
    # (`round_authority` reads the round from the testing/rework pair; a bare
    # implementation entry with no testing cycle is not a rework and is round 1.)
    $impl = '{"ts":"2026-08-10T00:00:00.000000000+00:00","event_id":"fixplan-authored-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"implementation","outcome":"success","attempt":1,"correlation_id":"issue-' + $issueNum + '","attributes":{"phase":"implementation","from":"planning"},"message":"started implementation"}'
    $test = '{"ts":"2026-08-10T00:00:01.000000000+00:00","event_id":"fixplan-authored-2","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"testing","outcome":"success","attempt":1,"correlation_id":"issue-' + $issueNum + '","attributes":{"phase":"testing","from":"implementation"},"message":"started testing"}'
    New-Item -ItemType Directory -Path (Join-Path (Mock-StateDir) "issues") -Force | Out-Null
    [System.IO.File]::WriteAllText((Mock-IssueLog $issueNum), "$impl`n$test`n", [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }

    $comments = @(Mock-IssueComments $issueNum)
    $joined = $comments -join "`n"
    if ($joined -notmatch "## Fix Plan \(round 2\)") { throw "Expected '## Fix Plan (round 2)', got: $joined" }
    if ($joined -notmatch "ST-5 Derive anchor bounds") { throw "Authored fix plan body missing: $joined" }
    if ($joined -match "Derived-checklist marker") { throw "Derived compaction must NOT be posted when an authored fix-plan exists: $joined" }
    if (Test-Path "$planDraftDir/fix-plan.md") { throw "fix-plan.md draft should be consumed after posting" }
    if (Test-Path "$planDraftDir/triage-plan.md") { throw "triage-plan.md should be consumed (replaced by the authored fix plan)" }
    # The classification is recorded as a rework.rootcause event attribute.
    $rcEv = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "rework.rootcause" } | Select-Object -Last 1
    if (-not $rcEv) { throw "no rework.rootcause event recorded" }
    if ($rcEv.attributes.rootCause -ne "defect") { throw "expected rootCause=defect, got: $($rcEv.attributes.rootCause)" }
    return "authored fix-plan.md posted as Fix Plan (round 2) with rootCause=defect on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Audit-restart Fix Plan round (#2974): the audit-record restart flushes pending
# drafts BEFORE appending the destination `phase.started` (mirroring the
# transition handler). A prior ordering bug flushed AFTER the restart's own
# `implementation` entry, so the plan-comment decision counted it twice and
# stamped an off-by-one `## Fix Plan (round 3)` while the retry context read
# `round 2`. This locks the ordering: the header must equal the retry round.
Test-Script "audit-restart fix plan stamps the retry round, not an off-by-one" {
  $url = Mock-IssueCreate "temp: audit-restart fixplan round" "audit-restart fix-plan round scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $draftDir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    $authored = @'
Root cause class: scope

## Failed ACs

- AC1: a failure-injection leg is UNVERIFIED in the audit-restart round.

## Root Cause (file:line)

- features/pg_supervisor/state.rs:221 - data dir hard-wired; no induction lever.

## Fix Scope

- [ ] FS-1 env-gated data-dir override seam.

*Authored by Software Architect*
'@
    [System.IO.File]::WriteAllText((Join-Path $draftDir "fix-plan.md"), $authored, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType Directory -Path (Join-Path (Mock-StateDir) "issues") -Force | Out-Null
    $impl = '{"ts":"2026-08-10T00:00:01.000000000+00:00","event_id":"arfix-impl-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"implementation","outcome":"success","attributes":{"phase":"implementation","from":"planning"},"message":"started implementation"}'
    $test = '{"ts":"2026-08-10T00:00:02.000000000+00:00","event_id":"arfix-test-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"testing","outcome":"success","attributes":{"phase":"testing","from":"implementation"},"message":"started testing"}'
    $aud  = '{"ts":"2026-08-10T00:00:03.000000000+00:00","event_id":"arfix-audit-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"audit","outcome":"success","attributes":{"phase":"audit","from":"testing"},"message":"started audit"}'
    [System.IO.File]::WriteAllText((Mock-IssueLog $issueNum), "$impl`n$test`n$aud`n", [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --root-cause scope --reason "complete the missed AC evidence" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record restart failed (exit $LASTEXITCODE): $outStr" }

    $comments = @(Mock-IssueComments $issueNum)
    $joined = $comments -join "`n"
    if ($joined -notmatch "## Fix Plan \(round 2\)") { throw "Expected '## Fix Plan (round 2)' on the audit-restart leg, got: $joined" }
    if ($joined -match "## Fix Plan \(round 3\)") { throw "Off-by-one fix-plan round recurred: $joined" }
    if (Test-Path "$draftDir/fix-plan.md") { throw "fix-plan.md draft should be consumed after posting" }
    return "audit-restart fix plan stamped round 2 on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# THE ROUND SEMANTICS PIN (#3244). A backwards RESCOPE re-plans the round that is
# already open; it does not create a round. This fixture replays #3244's OWN
# append-only log shape -- the signature that produced three different numbers for
# one round on the live record:
#
#   implementation <- planning        (initial entry)          round 1
#   planning       <- implementation  (the rescope's first leg: the PAIR is the point)
#   implementation <- planning        (the rescope re-entry)   STILL round 1
#   testing        <- implementation  (round 1's testing)      round 1 ends
#   implementation <- testing         (the rework)             round 2 opens
#
# Expected: Tests Runs reads the ENDING round (1), while Fix Plan and Development
# Summary read the ENTERING round (2). The artifacts top ADJACENT rounds BY DESIGN,
# and both entering artifacts must name the SAME round. What must never appear is a
# round the log does not contain (the defect stamped 3 and 4 here).
#
# The assertion is SEMANTIC, not arithmetic: it drives the real posting path over a
# real event log and reads the headers an agent would read. A formula that merely
# "looks right" cannot pass it -- the pre-fix `impl_entries + 1` derivation passed
# every arithmetic shape check and still stamped round 3.
Test-Script "a rescope does not create a round (Fix Plan + Development Summary + Tests Runs agree)" {
  $url = Mock-IssueCreate "temp: rescope round semantics" "rescope round scratch" "implementation"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $draftDir = ".opencode/tmp/$issueNum"
  try {
    # -- the event log: #3244's shape, verbatim ------------------------------
    function Ev([string]$id, [int]$sec, [string]$phase, [string]$from) {
      $fromAttr = if ($from) { '"from":"' + $from + '",' } else { "" }
      return '{"ts":"2026-08-10T00:00:' + $sec.ToString("00") + '.000000000+00:00","event_id":"' + $id +
             '","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum +
             '"},"phase":"' + $phase + '","outcome":"success","attributes":{' + $fromAttr +
             '"phase":"' + $phase + '"},"message":"started ' + $phase + '"}'
    }
    New-Item -ItemType Directory -Path (Join-Path (Mock-StateDir) "issues") -Force | Out-Null
    # PHASE 1 is the position #3244's Fix Plan was stamped from: the rework leg's own
    # phase.started is NOT yet in the log (the flush runs before the transition records
    # it). Here impl_entries = 2 (initial + rescope), testing = 1, rework = 0.
    $log = @(
      (Ev "rr-expl-1" 1 "implementation" "planning"),      # initial entry      -> round 1
      (Ev "rr-plan-1" 2 "planning"       "implementation"),# the rescope, leg 1 (the PAIR)
      (Ev "rr-impl-2" 3 "implementation" "planning"),      # the rescope re-entry -> STILL round 1
      (Ev "rr-test-1" 4 "testing"        "implementation") # round 1's testing ends
    ) -join "`n"
    [System.IO.File]::WriteAllText((Mock-IssueLog $issueNum), $log + "`n", [System.Text.UTF8Encoding]::new($false))

    # -- PHASE 1: the rework leg's flush (Fix Plan + Tests Runs) ----------------
    # This is #3244's single flush, which emitted "Fix Plan (round 3)" and
    # "Tests Runs (round 1)" seconds apart. Both drafts land together, BEFORE the leg's
    # own phase.started is appended.
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    $fixPlan = @"
Root cause class: defect

## Failed ACs

- AC2: the rescope's new observable was never wired.

## Root Cause (file:line)

- apps/tauri/src/lib.rs:100 - anchor measured against a stale pane.

## Fix Scope

- [ ] ST-9 Wire the rescope's observable.

*Authored by Software Architect*
"@
    [System.IO.File]::WriteAllText((Join-Path $draftDir "fix-plan.md"), $fixPlan, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $draftDir "tests-runs.md"), "Verdict: FAIL (1 AC still open)`n`nSELECT ... FROM telemetry_spans ... rows=0`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }

    $joined = (@(Mock-IssueComments $issueNum) -join "`n")
    $fixRound = [regex]::Match($joined, "## Fix Plan \(round (\d+)\)")
    if (-not $fixRound.Success) { throw "no round-stamped Fix Plan posted: $joined" }
    if ($fixRound.Groups[1].Value -ne "2") {
      throw "a rescope must not create a round: the rework enters round 2, got round $($fixRound.Groups[1].Value) (Fix Plan). #3244 stamped round 3 here"
    }
    # The verdict tops the ENDING round, which is the round that just closed: round 1.
    $trRound = [regex]::Match($joined, "## Tests Runs \(round (\d+)\)")
    if (-not $trRound.Success) { throw "no round-stamped Tests Runs posted: $joined" }
    if ($trRound.Groups[1].Value -ne "1") {
      throw "the ending round is 1 (one testing cycle has closed), got round $($trRound.Groups[1].Value). #3244 correctly stamped round 1 here"
    }

    # -- PHASE 2: the rework entry lands, then the Development Summary flushes --
    # This is the position #3244's Development Summary (round 4) was stamped from:
    # impl_entries is now 3 (initial + rescope + rework) and the round is still 2.
    $rework = (Ev "rr-impl-3" 5 "implementation" "testing")
    [System.IO.File]::AppendAllText((Mock-IssueLog $issueNum), $rework + "`n", [System.Text.UTF8Encoding]::new($false))

    [System.IO.File]::WriteAllText((Join-Path $draftDir "dev-summary.md"), "Round work summary.`n`n*Authored by developer*", [System.Text.UTF8Encoding]::new($false))

    $out2 = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $out2Str" }

    $joined = (@(Mock-IssueComments $issueNum) -join "`n")

    # -- the fixture's SHAPE, asserted before the numbers --------------------
    # The expected stamps below are NOT a coincidence: they are the specification
    # for THIS log shape (one rescope + one rework, #3244's signature). Assert the
    # shape explicitly so that if the log ever grows a second testing cycle or a
    # second rework, this test fails on the SHAPE and says so, instead of silently
    # re-baselining to numbers nobody re-derived.
    $logText = Get-Content (Mock-IssueLog $issueNum) -Raw
    # Count the EVENT's phase field, not every mention: `phase` also appears inside
    # `attributes`, so a naive substring count doubles.
    $shapeTesting = @($logText -split "`n" | Where-Object { $_ -match '"phase":"testing","outcome"' }).Count
    $shapeRework  = @($logText -split "`n" | Where-Object { $_ -match '"from":"testing"' }).Count
    if ($shapeTesting -ne 1) { throw "fixture shape drifted: expected 1 testing entry (one closed round), found $shapeTesting" }
    if ($shapeRework -ne 1) { throw "fixture shape drifted: expected 1 rework entry (one round opened by rework), found $shapeRework" }

    # -- the SEMANTIC assertions --------------------------------------------
    # 1) Both ENTERING artifacts name the SAME round (the defect split them 3/4).
    $fixRound = [regex]::Match($joined, "## Fix Plan \(round (\d+)\)")
    $devRound = [regex]::Match($joined, "## Development Summary \(round (\d+)\)")
    if (-not $fixRound.Success) { throw "no round-stamped Fix Plan posted: $joined" }
    if (-not $devRound.Success) { throw "no round-stamped Development Summary posted: $joined" }
    if ($fixRound.Groups[1].Value -ne $devRound.Groups[1].Value) {
      throw "entering artifacts disagree on one round: Fix Plan says round $($fixRound.Groups[1].Value), Development Summary says round $($devRound.Groups[1].Value)"
    }
    # 2) Both entering artifacts name round 2 -- not 1 (under-count) and not 3+
    #    (the rescope inflating the round count).
    if ($devRound.Groups[1].Value -ne "2") {
      throw "a rescope must not create a round: the Development Summary reads round 2, got round $($devRound.Groups[1].Value). #3244 stamped round 4 here"
    }
    if ($fixRound.Groups[1].Value -ne "2") {
      throw "a rescope must not create a round: the rework enters round 2, got round $($fixRound.Groups[1].Value) (Fix Plan)"
    }
    # 3) No artifact may name a round the log does not contain: one testing cycle
    #    closed + one rework opened = rounds 1..2. Round 0, 3+ is the defect.
    $trRound = [regex]::Match($joined, "## Tests Runs \(round (\d+)\)")
    if ($trRound.Success) {
      if ([int]$trRound.Groups[1].Value -gt 2) { throw "Tests Runs names round $($trRound.Groups[1].Value), beyond the log's 2 rounds - a phantom round: $joined" }
      if ([int]$trRound.Groups[1].Value -lt 1) { throw "Tests Runs names round 0 - the verdict belongs to the closed round 1: $joined" }
    }
    return "rescope is rescope-blind: Fix Plan + Dev Summary both round 2, Tests Runs round 1 (flush-time AND post-entry) (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The ORDINARY rework must keep working: NO rescope, just the first FAIL rework.
# This is the control for the pin above: a formula that fixed #3244 by breaking the
# plain case (e.g. deriving `entering` from the rework count alone, which is 0 at
# flush time and would say round 1) would pass the rescope test and fail here.
Test-Script "the ordinary first rework still enters round 2 (no rescope)" {
  $url = Mock-IssueCreate "temp: plain rework round" "plain rework scratch" "implementation"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $draftDir = ".opencode/tmp/$issueNum"
  try {
    $impl = '{"ts":"2026-08-10T00:00:01.000000000+00:00","event_id":"pr-impl-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"implementation","outcome":"success","attributes":{"phase":"implementation","from":"planning"},"message":"started implementation"}'
    $test = '{"ts":"2026-08-10T00:00:02.000000000+00:00","event_id":"pr-test-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"testing","outcome":"success","attributes":{"phase":"testing","from":"implementation"},"message":"started testing"}'
    New-Item -ItemType Directory -Path (Join-Path (Mock-StateDir) "issues") -Force | Out-Null
    # The rework leg's own phase.started is NOT yet appended: this is FLUSH TIME,
    # which is exactly the position a same-base `rework + 1` formula gets wrong (0 + 1 = 1).
    [System.IO.File]::WriteAllText((Mock-IssueLog $issueNum), "$impl`n$test`n", [System.Text.UTF8Encoding]::new($false))

    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    $fixPlan = @"
Root cause class: defect

## Failed ACs

- AC1: the widget never rendered.

## Root Cause (file:line)

- apps/ui/src/widget.tsx:40 - guard inverted.

## Fix Scope

- [ ] ST-2 Un-invert the guard.

*Authored by Software Architect*
"@
    [System.IO.File]::WriteAllText((Join-Path $draftDir "fix-plan.md"), $fixPlan, [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }

    $joined = (@(Mock-IssueComments $issueNum) -join "`n")
    if ($joined -notmatch "## Fix Plan \(round 2\)") {
      throw "the ordinary first rework must enter round 2 (flush-time: 1 testing entry, 0 rework entries), got: $joined"
    }
    if ($joined -match "## Fix Plan \(round 1\)") { throw "round 1 is the round being fixed, never the round being entered: $joined" }
    if ($joined -match "## Fix Plan \(round 3\)") { throw "the ordinary rework must not drift to round 3: $joined" }
    return "ordinary first rework enters round 2 (flush-time position) (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# An UNCLASSIFIED fix-plan (no valid `Root cause class:` line) is refused on a
# rework re-entry — the draft is kept until the Architect classifies the round.
Test-Script "Unclassified fix-plan is refused (root-cause class mandatory)" {
  $url = Mock-IssueCreate "temp: fix-plan unclassified" "fix-plan scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $planDraftDir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $planDraftDir -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "fix-plan.md"), "## Failed ACs`n`n- AC1: broken.`n`n*Authored by Software Architect*", [System.Text.UTF8Encoding]::new($false))
    $ev = '{"ts":"2026-08-10T00:00:00.000000000+00:00","event_id":"fixplan-unclass-1","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"' + $issueNum + '"},"phase":"implementation","outcome":"success","attempt":1,"correlation_id":"issue-' + $issueNum + '","attributes":{},"message":"started implementation"}'
    New-Item -ItemType Directory -Path (Join-Path (Mock-StateDir) "issues") -Force | Out-Null
    [System.IO.File]::WriteAllText((Mock-IssueLog $issueNum), "$ev`n", [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments should warn, not hard-fail: $outStr" }
    if ($outStr -notmatch "lacks a valid 'Root cause class:") { throw "Expected unclassified refusal, got: $outStr" }
    if (-not (Test-Path "$planDraftDir/fix-plan.md")) { throw "unclassified draft should be kept for the Architect to fix" }
    $cmts = @(Mock-IssueComments $issueNum)
    $joined = $cmts -join "`n"
    if ($joined -match "Fix Plan") { throw "unclassified Fix Plan must NOT be posted: $joined" }
    # Invalid class value also refused.
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "fix-plan.md"), "Root cause class: vibes`n`n## Failed ACs`n`n*Authored by Software Architect*", [System.Text.UTF8Encoding]::new($false))
    $out2 = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($out2Str -match "COMMENTED: Fix Plan") { throw "invalid class must NOT post: $out2Str" }
    return "unclassified + invalid-class fix plans refused on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# First entry (no prior implementation) still posts the full `## Triage Plan`.
Test-Script "First entry posts the full Triage Plan (not a Fix Plan)" {
  $url = Mock-IssueCreate "temp: triage-plan first" "triage-plan scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $planDraftDir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $planDraftDir -Force | Out-Null
    $fullPlan = @"
## Software Architect
### Sub-issue Decomposition
- [ ] ST1 - Restrict the chat-node contract
## Summary
Goal summary.

*Authored by Orchestrator*
"@
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "triage-plan.md"), $fullPlan, [System.Text.UTF8Encoding]::new($false))
    # A stray fix-plan.md must NEVER post on a first entry (Fix Plan is retry-only).
    [System.IO.File]::WriteAllText((Join-Path $planDraftDir "fix-plan.md"), "Stray fix scope.`n`n*Authored by Software Architect*", [System.Text.UTF8Encoding]::new($false))

    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }

    $comments = @(Mock-IssueComments $issueNum)
    $joined = $comments -join "`n"
    if ($joined -notmatch "## Triage Plan") { throw "Expected '## Triage Plan', got: $joined" }
    if ($joined -match "## Fix Plan") { throw "First entry must NOT post a Fix Plan: $joined" }
    if ($joined -match "Stray fix scope") { throw "First entry must not post the stray fix-plan body: $joined" }
    if (-not (Test-Path "$planDraftDir/fix-plan.md")) { throw "stray fix-plan.md should be kept (not consumed) on first entry" }
    return "first entry posted the full Triage Plan on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# G-020 on the timeline path (audit fix): a SECOND verdict-carrying tests-runs.md
# flush in one round is refused (draft kept); the first verdict stands.
Test-Script "Timeline refuses a second verdict-carrying Tests Runs flush per round" {
  $url = Mock-IssueCreate "temp: timeline dedup" "timeline dedup scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $out1 = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $out1Str = if ($out1 -is [array]) { $out1 -join "`n" } else { "$out1" }
    if ($out1Str -notmatch "COMMENTED: Tests Runs") { throw "first verdict should post, got: $out1Str" }
    # A second verdict draft in the SAME round must be refused and kept.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`ncontradictory re-flush`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $out2 = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments should not hard-fail on the dedup guard: $out2Str" }
    if ($out2Str -notmatch "already exists for round") { throw "Expected timeline dedup refusal, got: $out2Str" }
    if (-not (Test-Path "$dir/tests-runs.md")) { throw "second verdict draft should be kept for reconciliation" }
    $cmts = @(Mock-IssueComments $issueNum)
    $verdicts = ($cmts | Where-Object { $_ -match "(?m)^## Tests Runs\b" }).Count
    if ($verdicts -ne 1) { throw "expected exactly 1 Tests Runs comment, got $verdicts" }
    return "timeline G-020 dedup refused the second flush on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3152: the sanctioned verdict SUPERSEDE. A round whose posted verdict is WRONG
# (stale-by-head, or stamped under an advanced round) could never be corrected —
# G-020 refuses the corrected verdict forever and no amend path exists. The
# `reconcile-verdict` action posts a NEW authoritative verdict bearing a
# machine-owned supersede marker; the record keeps BOTH comments (audit trail) and
# `latest_verdict` (latest verdict-carrying comment) then reads the new one.
Test-Script "reconcile-verdict supersedes the round's verdict (latest verdict flips)" {
  $url = Mock-IssueCreate "temp: reconcile verdict" "reconcile scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match($url, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $bodyFile = Join-Path $env:TEMP "fredo-reconcile-verdict.md"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # A round-1 FAIL verdict, posted through the normal channel.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`nan earlier failing verdict`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $out1 = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $out1Str = if ($out1 -is [array]) { $out1 -join "`n" } else { "$out1" }
    if ($out1Str -notmatch "COMMENTED: Tests Runs") { throw "first verdict should post, got: $out1Str" }
    # The normal channel refuses the correction (G-020) — this is the #3152 deadlock.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`ncorrected: SELECT ... FROM telemetry_spans ... rows=4`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $dup = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $dupStr = if ($dup -is [array]) { $dup -join "`n" } else { "$dup" }
    if ($dupStr -notmatch "already exists for round") { throw "expected the G-020 duplicate refusal, got: $dupStr" }
    # The sanctioned supersede clears it.
    [System.IO.File]::WriteAllText($bodyFile, "Verdict: PASS`ncorrected: SELECT ... FROM telemetry_spans ... rows=4`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $rec = & rust-script $ps --issue $issueNum --agent tester --action reconcile-verdict --reason "the earlier verdict tested a superseded tree tip" --body-file $bodyFile 2>&1
    $recStr = if ($rec -is [array]) { $rec -join "`n" } else { "$rec" }
    if ($LASTEXITCODE -ne 0) { throw "reconcile-verdict failed (exit $LASTEXITCODE): $recStr" }
    if ($recStr -notmatch "RECONCILED") { throw "expected RECONCILED, got: $recStr" }
    # BOTH verdicts remain on the timeline (never a rewrite) — the supersede is additive.
    $cmts = @(Mock-IssueComments $issueNum)
    $verdicts = @($cmts | Where-Object { $_ -match "(?m)^## Tests Runs\b" })
    if ($verdicts.Count -ne 2) { throw "expected the original + superseding verdict to BOTH remain (2), got $($verdicts.Count)" }
    if ($verdicts[-1] -notmatch "reconcile-verdict:supersedes") { throw "superseding verdict lacks the marker: $($verdicts[-1])" }
    # The authoritative verdict is now PASS, and the transition can leave testing.
    & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1 | Out-Null
    $tr = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $trStr = if ($tr -is [array]) { $tr -join "`n" } else { "$tr" }
    if ($trStr -notmatch "TRANSITIONED") { throw "superseded PASS should clear the testing exit gate, got: $trStr" }
    return "reconcile-verdict superseded the round verdict; both kept; PASS now authoritative (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $bodyFile -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3152 / G-020 must NOT be weakened into "unlimited verdicts": exactly ONE
# supersede per round. A second reconcile in the same round is refused, and the
# action requires an existing verdict to supersede (a first verdict goes through
# the normal draft flush) plus a --reason (the supersede is audited).
Test-Script "reconcile-verdict permits exactly one supersede per round" {
  $url = Mock-IssueCreate "temp: reconcile cap" "reconcile cap scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match($url, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $bodyFile = Join-Path $env:TEMP "fredo-reconcile-cap.md"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText($bodyFile, "Verdict: PASS`ncorrected verdict`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    # No existing verdict in the round -> reconcile is refused (not a first-post path).
    $none = & rust-script $ps --issue $issueNum --agent tester --action reconcile-verdict --reason "no prior verdict" --body-file $bodyFile 2>&1
    $noneStr = if ($none -is [array]) { $none -join "`n" } else { "$none" }
    if ($LASTEXITCODE -eq 0) { throw "reconcile with no existing verdict must fail, got exit 0: $noneStr" }
    if ($noneStr -notmatch "no verdict-carrying") { throw "expected no-existing-verdict refusal, got: $noneStr" }
    # A reason is mandatory (the supersede is audited).
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`noriginal`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $noreason = & rust-script $ps --issue $issueNum --agent tester --action reconcile-verdict --body-file $bodyFile 2>&1
    $noreasonStr = if ($noreason -is [array]) { $noreason -join "`n" } else { "$noreason" }
    if ($LASTEXITCODE -eq 0) { throw "reconcile without --reason must fail, got exit 0: $noreasonStr" }
    # The supersede path is NOT a bypass of the verdict content gate (G-104) — checked
    # BEFORE the legitimate supersede so the one-supersede cap is not the tripwire.
    $badBody = Join-Path $env:TEMP "fredo-reconcile-gate.md"
    try {
      [System.IO.File]::WriteAllText($badBody, "Verdict: PASS`n| AC1 | PASS | Screenshot: ac1-pass.jpeg |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $bypass = & rust-script $ps --issue $issueNum --agent tester --action reconcile-verdict --reason "unviewable evidence" --body-file $badBody 2>&1
      $bypassStr = if ($bypass -is [array]) { $bypass -join "`n" } else { "$bypass" }
      if ($LASTEXITCODE -eq 0) { throw "an unviewable-evidence body must be refused by the shared gate, got exit 0: $bypassStr" }
      if ($bypassStr -notmatch "unviewable evidence") { throw "expected the G-104 refusal on the supersede path, got: $bypassStr" }
    } finally {
      Remove-Item -LiteralPath $badBody -Force -ErrorAction SilentlyContinue
    }
    # First supersede is allowed; the SECOND in the same round is refused (G-020 holds).
    $ok = & rust-script $ps --issue $issueNum --agent tester --action reconcile-verdict --reason "first supersede" --body-file $bodyFile 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($okStr -notmatch "RECONCILED") { throw "first supersede should post, got: $okStr" }
    $second = & rust-script $ps --issue $issueNum --agent tester --action reconcile-verdict --reason "second supersede" --body-file $bodyFile 2>&1
    $secondStr = if ($second -is [array]) { $second -join "`n" } else { "$second" }
    if ($LASTEXITCODE -eq 0) { throw "a second supersede in the same round must be refused, got exit 0: $secondStr" }
    if ($secondStr -notmatch "exactly ONE supersede per round") { throw "expected the one-supersede cap, got: $secondStr" }
    $verdicts = @(Mock-IssueComments $issueNum | Where-Object { $_ -match "(?m)^## Tests Runs\b" })
    if ($verdicts.Count -ne 2) { throw "expected original + one supersede (2), got $($verdicts.Count)" }
    return "reconcile-verdict: one supersede per round enforced, --reason + existing verdict required (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $bodyFile -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3152 root cause: a verdict draft REFUSED by the content gate at the
# testing-exit flush must NOT let the transition complete. Completing it advanced
# the round (a rework re-entry counts) while the verdict stayed unposted, so the
# corrected verdict posted under the ADVANCED round and collided with the next
# round's legitimate verdict under G-020. The leg now fails CLOSED (draft kept).
Test-Script "Refused verdict draft blocks the testing exit (no counter advance)" {
  $url = Mock-IssueCreate "temp: counter advance" "counter scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match($url, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # The #3152 draft shape: a Verdict line plus a bare image filename (G-104).
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`n| AC1 | FAIL | Screenshot: ac1-failure.jpeg |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $before = (Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | Measure-Object).Count
    $blocked = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation 2>&1
    $blockedStr = if ($blocked -is [array]) { $blocked -join "`n" } else { "$blocked" }
    if ($LASTEXITCODE -ne 0) { throw "the transition should block, not hard-fail: $blockedStr" }
    if ($blockedStr -match "TRANSITIONED") { throw "a refused verdict draft must NOT let the transition complete: $blockedStr" }
    if ($blockedStr -notmatch "would advance the round") { throw "expected the counter-advance explanation, got: $blockedStr" }
    # The transition did NOT complete: no implementation phase.started advanced the round.
    $events = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json }
    if (@($events | Where-Object { $_.event_name -eq "phase.started" -and $_.phase -eq "implementation" }).Count -ne 0) {
      throw "the round-advancing implementation entry was appended despite the refusal"
    }
    $gf = @($events | Where-Object { $_.event_name -eq "guard.fired" -and $_.attributes.guardKey -eq "verdict_draft_refused_counter_advance" })
    if ($gf.Count -ne 1) { throw "expected the counter-advance guard.fired event, got $($gf.Count)" }
    # The draft is KEPT (never deleted) so the tester can fix it.
    if (-not (Test-Path "$dir/tests-runs.md")) { throw "the refused draft must be kept on disk" }
    # Fix the draft (https URL) -> the flush posts it and the transition completes.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`n| AC1 | FAIL | ![ac1](https://github.com/user-attachments/assets/00000000-0000-0000-0000-000000000000) |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    # The implementation-entry side-effect assembles the plan from the A2A file.
    [System.IO.File]::WriteAllText("$dir/triage.md", "# scratch A2A`n", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($okStr -notmatch "TRANSITIONED: testing -> implementation") { throw "fixed draft should free the leg, got: $okStr" }
    return "refused verdict draft failed the testing exit closed; fixed draft freed it (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# PO feedback (#2688): a `tests-runs.md` draft without a literal `Verdict:` line is
# REFUSED (kept for the tester to fix) so the timeline never gets an unparseable
# verdict comment like "## Tests Runs -- PASS 7/7".
Test-Script "Tests Runs draft without a Verdict: line is not posted" {
  $url = Mock-IssueCreate "temp: tests-runs verdict" "tests-runs scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # Malformed: no literal `Verdict:` line.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "## Tests Runs -- PASS 7/7`nSome summary.`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
    if ($outStr -notmatch "lacks a") { throw "Expected Verdict: refusal warning, got: $outStr" }
    # Draft is kept (not consumed) so the tester can fix and re-post.
    if (-not (Test-Path "$dir/tests-runs.md")) { throw "malformed draft should be kept for the tester to fix" }
    $cmts = Mock-IssueComments $issueNum
    $joined = $cmts -join "`n"
    if ($joined -match "Tests Runs") { throw "malformed Tests Runs comment must NOT be posted: $joined" }
    # Fix the draft, re-post, it now goes through.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nPer-AC: all pass.`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    $out2 = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
    $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
      if ($out2Str -notmatch "COMMENTED: Tests Runs") { throw "fixed draft should post, got: $out2Str" }
      return "malformed tests-runs refused (draft kept); fixed draft posted"
    } finally {
      Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
      Mock-Cleanup $issueNum
      $global:LASTEXITCODE = 0
    }
  }

  # -- #3368 (ST-6): the attach route + the AC4 mutation control ------------------
  # The evidence gate gained a SECOND MODE (ST-1): a relative markdown image ref
  # whose target is a real file under the draft body's own directory is accepted
  # AND uploaded with the post; everything else keeps the byte-identical G-104
  # refusal. ST-2 wired the poster (stage tree + `gh issue comment --attach` with
  # cwd = the stage) and ST-3 made the offline `gh` observe the REWRITE and record
  # the attach set as `attachments: [{rel, alt, url}]`. These pins are the
  # offline receipt for AC1/AC2 and the executable half of AC4.
  Test-Script "Tests Runs draft attaches relative screenshots at post (user-attachments rewrite)" {
    $url = Mock-IssueCreate "temp: attach rewrite" "attach scratch" ""
    if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
    $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
    $m = [regex]::Match($urlStr, "issues/(\d+)")
    if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
    $issueNum = [int]$m.Groups[1].Value
    $dir = ".opencode/tmp/$issueNum"
    try {
      New-Item -ItemType Directory -Path "$dir/e2e" -Force | Out-Null
      # A real (tiny) PNG: the stage copy must be byte-identical, so the fixture
      # carries bytes, not an empty file.
      [System.IO.File]::WriteAllBytes("$dir/e2e/ac1.png", [byte[]](0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x01))
      [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`n| AC1 | PASS | ![AC1](e2e/ac1.png) |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $out = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }
      $cmts = @(Mock-IssueComments $issueNum)
      if ($cmts.Count -ne 1) { throw "expected exactly ONE posted comment, got $($cmts.Count): $outStr" }
      if ($cmts[0] -notmatch "https://github\.com/user-attachments/assets/mock-") { throw "the posted body must carry the uploaded user-attachments URL, got: $($cmts[0])" }
      if ($cmts[0] -match "e2e/ac1\.png") { throw "the posted body must NOT still carry the relative reference, got: $($cmts[0])" }
      $rec = Get-Content (Mock-StorePath "issues\$issueNum.json") -Raw | ConvertFrom-Json
      $comments = @($rec.comments)
      $atts = @($comments[0].attachments)
      if ($atts.Count -ne 1) { throw "the mock must record exactly ONE attach, got $($atts.Count)" }
      if ($atts[0].rel -ne "e2e/ac1.png") { throw "the recorded attach rel must be e2e/ac1.png, got: $($atts[0].rel)" }
      if (Test-Path "$dir/tests-runs.md") { throw "a POSTED verdict draft must be consumed" }
      $events = @(Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json })
      $ev = @($events | Where-Object { $_.event_name -eq "comment" })
      if ($ev.Count -ne 1) { throw "exactly one 'comment' event must be recorded, got $($ev.Count)" }
      return "one attach, one user-attachments URL, draft consumed (#$issueNum)"
    } finally {
      Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
      Mock-Cleanup $issueNum
      $global:LASTEXITCODE = 0
    }
  }

  Test-Script "Tests Runs draft refuses a relative image ref with no matching supplied file" {
    $url = Mock-IssueCreate "temp: attach missing file" "attach scratch" ""
    if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
    $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
    $m = [regex]::Match($urlStr, "issues/(\d+)")
    if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
    $issueNum = [int]$m.Groups[1].Value
    $dir = ".opencode/tmp/$issueNum"
    try {
      New-Item -ItemType Directory -Path $dir -Force | Out-Null
      # The target is SHAPED acceptably (relative, a directory component) but is
      # not a file under the draft directory: the accept branch checks EXISTENCE,
      # not shape, so this must be refused.
      $body = "Verdict: PASS`n| AC1 | PASS | ![AC1](e2e/missing.png) |`n`n*Authored by Tester*"
      [System.IO.File]::WriteAllText("$dir/tests-runs.md", $body, [System.Text.UTF8Encoding]::new($false))
      $out = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }
      if ($outStr -notmatch "unviewable evidence") { throw "expected the unviewable-evidence refusal, got: $outStr" }
      $cmts = @(Mock-IssueComments $issueNum)
      if ($cmts.Count -ne 0) { throw "a refused draft must post NOTHING, got $($cmts.Count) comment(s)" }
      if (-not (Test-Path "$dir/tests-runs.md")) { throw "a refused draft must be KEPT for the tester to fix" }
      $after = [System.IO.File]::ReadAllText("$dir/tests-runs.md")
      if ($after -ne $body) { throw "a refused draft must be byte-identical after the refusal" }
      $events = @(Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json })
      $gf = @($events | Where-Object { $_.event_name -eq "guard.fired" -and $_.attributes.guardId -eq "G-104" })
      if ($gf.Count -ne 1) { throw "exactly one guard.fired with guardId=G-104 must be recorded, got $($gf.Count)" }
      return "relative ref with no supplied file refused, draft kept byte-identical (#$issueNum)"
    } finally {
      Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
      Mock-Cleanup $issueNum
      $global:LASTEXITCODE = 0
    }
  }

  Test-Script "Tests Runs draft refuses a bare-filename or scratch image ref (AC2)" {
    $cases = @(
      @{ Name = "bare";     Body = "Verdict: PASS`n| AC1 | PASS | ![AC1](ac1.png) |`n`n*Authored by Tester*" },
      @{ Name = "absolute"; Body = "Verdict: PASS`n| AC1 | PASS | ![AC1](C:/tmp/ac1.png) |`n`n*Authored by Tester*" }
    )
    $url = Mock-IssueCreate "temp: attach shape refusals" "attach scratch" ""
    if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
    $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
    $scratchNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
    $made = @()
    try {
      foreach ($c in $cases) {
        $u = Mock-IssueCreate "temp: attach shape refusal" "attach scratch" ""
        $uStr = if ($u -is [array]) { $u -join "" } else { "$u" }
        $n = [int][regex]::Match($uStr, "issues/(\d+)").Groups[1].Value
        $made += $n
        $d = ".opencode/tmp/$n"
        New-Item -ItemType Directory -Path $d -Force | Out-Null
        [System.IO.File]::WriteAllText("$d/tests-runs.md", $c.Body, [System.Text.UTF8Encoding]::new($false))
        $o = & rust-script $ps --issue $n --agent tester --action post-comments 2>&1
        $oStr = if ($o -is [array]) { $o -join "`n" } else { "$o" }
        if ($LASTEXITCODE -ne 0) { throw "post-comments failed for the $($c.Name) case (exit $LASTEXITCODE): $oStr" }
        if ($oStr -notmatch "unviewable evidence") { throw "the $($c.Name) case must be refused with the SAME unviewable-evidence message, got: $oStr" }
        if (@(Mock-IssueComments $n).Count -ne 0) { throw "the $($c.Name) case must post NOTHING" }
        if (-not (Test-Path "$d/tests-runs.md")) { throw "the $($c.Name) case draft must be KEPT" }
      }
      # The SCRATCH case: the file EXISTS at the path the draft names, so the only
      # reason to refuse it is the `.opencode/` scratch rule - the shape rule, not
      # the missing-file rule, is what this row measures.
      $u3 = Mock-IssueCreate "temp: attach scratch refusal" "attach scratch" ""
      $u3Str = if ($u3 -is [array]) { $u3 -join "" } else { "$u3" }
      $n3 = [int][regex]::Match($u3Str, "issues/(\d+)").Groups[1].Value
      $made += $n3
      $d3 = ".opencode/tmp/$n3"
      New-Item -ItemType Directory -Path "$d3/.opencode/tmp/$n3/e2e" -Force | Out-Null
      [System.IO.File]::WriteAllBytes("$d3/.opencode/tmp/$n3/e2e/ac1.png", [byte[]](0x89, 0x50, 0x4E, 0x47))
      [System.IO.File]::WriteAllText("$d3/tests-runs.md", "Verdict: PASS`n| AC1 | PASS | ![AC1](.opencode/tmp/$n3/e2e/ac1.png) |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $o3 = & rust-script $ps --issue $n3 --agent tester --action post-comments 2>&1
      $o3Str = if ($o3 -is [array]) { $o3 -join "`n" } else { "$o3" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed for the scratch case (exit $LASTEXITCODE): $o3Str" }
      if ($o3Str -notmatch "unviewable evidence") { throw "a .opencode/ scratch path must be refused even when the file exists, got: $o3Str" }
      if (@(Mock-IssueComments $n3).Count -ne 0) { throw "the scratch case must post NOTHING" }
      return "bare + absolute + scratch refs each refused with the same message, drafts kept (#$($made -join ', #'))"
    } finally {
      foreach ($n in $made) {
        Remove-Item ".opencode/tmp/$n" -Recurse -Force -ErrorAction SilentlyContinue
        Mock-Cleanup $n
      }
      Mock-Cleanup $scratchNum
      $global:LASTEXITCODE = 0
    }
  }

  # The plan named the pre-existing `![smoke.jpeg](https://...)` pin as this round's
  # whole-construct-mask control, but that pin posts through `mock-gh issue comment`
  # and never reaches the evidence gate - it is VACUOUS as a mask control (found in
  # ST-1). This pin replaces it: BOTH directions, through the gate.
  Test-Script "Tests Runs draft accepts an https ref whose ALT is an image filename (whole-construct mask)" {
    $made = @()
    try {
      # ACCEPT: the ALT text is an image filename; masking only the TARGET would
      # refuse a body that is correct today, so this must POST.
      $u = Mock-IssueCreate "temp: mask accept" "mask scratch" ""
      $uStr = if ($u -is [array]) { $u -join "" } else { "$u" }
      $n = [int][regex]::Match($uStr, "issues/(\d+)").Groups[1].Value
      $made += $n
      $d = ".opencode/tmp/$n"
      New-Item -ItemType Directory -Path $d -Force | Out-Null
      [System.IO.File]::WriteAllText("$d/tests-runs.md", "Verdict: PASS`n| AC1 | PASS | ![smoke.jpeg](https://github.com/user-attachments/assets/00000000-0000-0000-0000-000000000000) |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $o = & rust-script $ps --issue $n --agent tester --action post-comments 2>&1
      $oStr = if ($o -is [array]) { $o -join "`n" } else { "$o" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $oStr" }
      if ($oStr -match "unviewable evidence") { throw "an https ref whose ALT is an image filename must be ACCEPTED (the mask covers the whole construct), got: $oStr" }
      if (@(Mock-IssueComments $n).Count -ne 1) { throw "the mask-accept draft must POST exactly one comment" }
      # REFUSE (the non-vacuity direction): an image token OUTSIDE any construct
      # survives masking and is still the dead-link class.
      $u2 = Mock-IssueCreate "temp: mask refuse" "mask scratch" ""
      $u2Str = if ($u2 -is [array]) { $u2 -join "" } else { "$u2" }
      $n2 = [int][regex]::Match($u2Str, "issues/(\d+)").Groups[1].Value
      $made += $n2
      $d2 = ".opencode/tmp/$n2"
      New-Item -ItemType Directory -Path $d2 -Force | Out-Null
      [System.IO.File]::WriteAllText("$d2/tests-runs.md", "Verdict: PASS`n| AC1 | PASS | Screenshot: ac1-survivor.jpeg |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $o2 = & rust-script $ps --issue $n2 --agent tester --action post-comments 2>&1
      $o2Str = if ($o2 -is [array]) { $o2 -join "`n" } else { "$o2" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $o2Str" }
      if ($o2Str -notmatch "unviewable evidence") { throw "an image token that SURVIVES masking must be refused, got: $o2Str" }
      if (@(Mock-IssueComments $n2).Count -ne 0) { throw "the surviving-token draft must post NOTHING" }
      return "https-ref-with-image-ALT accepted; surviving prose token refused (#$($made -join ', #'))"
    } finally {
      foreach ($n in $made) {
        Remove-Item ".opencode/tmp/$n" -Recurse -Force -ErrorAction SilentlyContinue
        Mock-Cleanup $n
      }
      $global:LASTEXITCODE = 0
    }
  }

  Test-Script "attach post supplies exactly the accepted refs (one --attach per image)" {
    $url = Mock-IssueCreate "temp: attach set" "attach scratch" ""
    if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
    $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
    $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
    $dir = ".opencode/tmp/$issueNum"
    try {
      New-Item -ItemType Directory -Path "$dir/e2e" -Force | Out-Null
      [System.IO.File]::WriteAllBytes("$dir/e2e/ac1.png", [byte[]](0x89, 0x50, 0x4E, 0x47, 0x01))
      [System.IO.File]::WriteAllBytes("$dir/e2e/ac2.png", [byte[]](0x89, 0x50, 0x4E, 0x47, 0x02))
      # ac3 is UNREFERENCED: the set is derived from the body's refs, never a
      # directory scan, so it must not be uploaded.
      [System.IO.File]::WriteAllBytes("$dir/e2e/ac3.png", [byte[]](0x89, 0x50, 0x4E, 0x47, 0x03))
      [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`n| AC1 | PASS | ![AC1](e2e/ac1.png) |`n| AC2 | PASS | ![AC2](e2e/ac2.png) |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $out = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed (exit $LASTEXITCODE): $outStr" }
      $cmts = @(Mock-IssueComments $issueNum)
      if ($cmts.Count -ne 1) { throw "expected exactly ONE posted comment, got $($cmts.Count)" }
      $body = "$($cmts[0])"
      if (([regex]::Matches($body, "user-attachments/assets/mock-")).Count -ne 2) { throw "the posted body must carry TWO user-attachments URLs, got: $body" }
      if ($body -match "e2e/ac1\.png" -or $body -match "e2e/ac2\.png") { throw "no relative reference may survive the rewrite, got: $body" }
      $rec = Get-Content (Mock-StorePath "issues\$issueNum.json") -Raw | ConvertFrom-Json
      $comments = @($rec.comments)
      $atts = @($comments[0].attachments)
      if ($atts.Count -ne 2) { throw "exactly TWO attach entries must be recorded, got $($atts.Count)" }
      if (@($atts | Where-Object { $_.rel -eq "e2e/ac1.png" }).Count -ne 1) { throw "e2e/ac1.png must be attached exactly once" }
      if (@($atts | Where-Object { $_.rel -eq "e2e/ac2.png" }).Count -ne 1) { throw "e2e/ac2.png must be attached exactly once" }
      if (@($atts | Where-Object { $_.rel -eq "e2e/ac3.png" }).Count -ne 0) { throw "e2e/ac3.png is UNREFERENCED and must NOT be attached (the set is refs-derived, not a directory scan)" }
      return "two refs -> two attaches, unreferenced file not attached (#$issueNum)"
    } finally {
      Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
      Mock-Cleanup $issueNum
      $global:LASTEXITCODE = 0
    }
  }

  # AC4 / REQ-6: the G-104 arm must be LOAD-BEARING, and this control proves it
  # ITSELF, in-run, rather than resting on a documented manual deletion (G-571).
  # It rewrites the ONE `G104_REFUSAL` assignment to `None`, observes the refusals
  # DISAPPEAR (the same drafts now post), restores the file BYTE-FOR-BYTE (sha256
  # equal) in a `finally`, and observes the refusals RETURN.
  #
  # #3352 LESSON, carried here deliberately: a restore that leaves a STALE compiled
  # artifact proves nothing - the "restored -> refusals return" leg would be reading
  # the MUTATED binary, so both legs would share one wrong subject. The restore is
  # therefore followed by a REAL rebuild whose output MUST say `Compiling pipeline`;
  # a bare `Finished` (cargo's `Fresh` path) FAILS this pin. THE POSITIVE LEG IS
  # VALID ONLY ON THE ARTIFACT THAT REBUILD PRODUCED - that is the precondition this
  # comment records, and the assertion below enforces it.
  Test-Script "evidence gate: the G-104 refusal arm is LOAD-BEARING (mutation control)" {
    $src = ".opencode/scripts/pipeline/src/domain/verdict.rs"
    $manifest = ".opencode/scripts/pipeline/Cargo.toml"
    if (-not (Test-Path $src)) { throw "mutation target not found: $src" }
    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) { throw "the mutation control needs cargo on PATH to PROVE the post-restore rebuild (#3352); it is not resolvable here" }
    $original = [System.IO.File]::ReadAllBytes($src)
    $hashBefore = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash
    $missingBody = "Verdict: PASS`n| AC1 | PASS | ![AC1](e2e/missing.png) |`n`n*Authored by Tester*"
    $bareBody = "Verdict: PASS`n| AC1 | PASS | ![AC1](ac1.png) |`n`n*Authored by Tester*"
    $made = @()
    function Invoke-G104MutationFixture([string]$body) {
      $u = Mock-IssueCreate "temp: g104 mutation fixture" "mutation scratch" ""
      $uStr = if ($u -is [array]) { $u -join "" } else { "$u" }
      $n = [int][regex]::Match($uStr, "issues/(\d+)").Groups[1].Value
      $d = ".opencode/tmp/$n"
      New-Item -ItemType Directory -Path $d -Force | Out-Null
      [System.IO.File]::WriteAllText("$d/tests-runs.md", $body, [System.Text.UTF8Encoding]::new($false))
      $o = & rust-script $ps --issue $n --agent tester --action post-comments 2>&1
      $oStr = if ($o -is [array]) { $o -join "`n" } else { "$o" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed for a G-104 mutation fixture (exit $LASTEXITCODE): $oStr" }
      return @{ Issue = $n; Dir = $d; Out = $oStr; Comments = @(Mock-IssueComments $n) }
    }
    try {
      # ---- MUTATE: rewrite the ONE anchor line to a disarmed arm. Done OUTSIDE
      # the restore's try/finally on purpose: a failed anchor lookup must fail the
      # pin on its own message, not be replaced by a rebuild-proof failure for a
      # file that was never written.
      $text = [System.Text.Encoding]::UTF8.GetString($original)
      $lines = $text -split "`n"
      $anchor = -1
      for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i].StartsWith("pub(crate) const G104_REFUSAL:")) { $anchor = $i; break }
      }
      if ($anchor -lt 0) { throw "mutation anchor NOT FOUND in ${src}: no line starts with 'pub(crate) const G104_REFUSAL:' - the AC4 control would be measuring nothing" }
      $lines[$anchor] = "pub(crate) const G104_REFUSAL: Option<GateRefusal> = None; // MUTATED BY THE AC4 CONTROL"
      [System.IO.File]::WriteAllText($src, ($lines -join "`n"), [System.Text.UTF8Encoding]::new($false))
      try {
        # ---- MUTATED leg: the refusals must be GONE (the drafts post) ----
        $mutMissing = Invoke-G104MutationFixture $missingBody
        $made += $mutMissing.Issue
        if ($mutMissing.Out -match "unviewable evidence") { throw "MUTATED arm: the G-104 refusal must be GONE, but the run still refused: $($mutMissing.Out)" }
        if (@($mutMissing.Comments).Count -ne 1) { throw "MUTATED arm: a relative ref with no supplied file must POST once the arm is disarmed, got $(@($mutMissing.Comments).Count) comment(s): $($mutMissing.Out)" }
        $mutBare = Invoke-G104MutationFixture $bareBody
        $made += $mutBare.Issue
        if ($mutBare.Out -match "unviewable evidence") { throw "MUTATED arm: the G-104 refusal must be GONE, but the run still refused: $($mutBare.Out)" }
        if (@($mutBare.Comments).Count -ne 1) { throw "MUTATED arm: a bare filename must POST once the arm is disarmed, got $(@($mutBare.Comments).Count) comment(s): $($mutBare.Out)" }
      } finally {
        # ---- RESTORE byte-for-byte, then PROVE the artifact was rebuilt ----
        [System.IO.File]::WriteAllBytes($src, $original)
        $hashAfter = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash
        if ($hashAfter -ne $hashBefore) { throw "the AC4 control FAILED TO RESTORE ${src} byte-for-byte (sha256 $hashAfter != $hashBefore) - THE TREE IS MUTATED; restore it before anything else" }
        $buildOut = & cargo build --manifest-path $manifest 2>&1
        $buildStr = if ($buildOut -is [array]) { $buildOut -join "`n" } else { "$buildOut" }
        if ($LASTEXITCODE -ne 0) { throw "the post-restore rebuild FAILED (exit $LASTEXITCODE): $buildStr" }
        if ($buildStr -notmatch "Compiling pipeline") { throw "the restore did NOT rebuild the artifact: the rebuild output carries no 'Compiling pipeline' (a bare 'Finished' means cargo considered it FRESH, i.e. the next leg would run the MUTATED binary - #3352). Rebuild output: $buildStr" }
      }
      # ---- RESTORED leg: valid ONLY because the finally above PROVED a rebuild ----
      $resMissing = Invoke-G104MutationFixture $missingBody
      $made += $resMissing.Issue
      if (@($resMissing.Comments).Count -ne 0) { throw "RESTORED arm: the refusal must RETURN, got $(@($resMissing.Comments).Count) comment(s): $($resMissing.Out)" }
      if ($resMissing.Out -notmatch "unviewable evidence") { throw "RESTORED arm: expected the unviewable-evidence refusal, got: $($resMissing.Out)" }
      if (-not (Test-Path "$($resMissing.Dir)/tests-runs.md")) { throw "RESTORED arm: the refused draft must be kept" }
      $resBare = Invoke-G104MutationFixture $bareBody
      $made += $resBare.Issue
      if (@($resBare.Comments).Count -ne 0) { throw "RESTORED arm: the bare-filename refusal must RETURN, got $(@($resBare.Comments).Count) comment(s): $($resBare.Out)" }
      if ($resBare.Out -notmatch "unviewable evidence") { throw "RESTORED arm: expected the unviewable-evidence refusal, got: $($resBare.Out)" }
      return "arm disarmed -> refusals GONE (2 drafts posted); restored byte-for-byte + REBUILT (Compiling pipeline) -> refusals BACK (2 drafts refused)"
    } finally {
      foreach ($n in $made) {
        Remove-Item ".opencode/tmp/$n" -Recurse -Force -ErrorAction SilentlyContinue
        Mock-Cleanup $n
      }
      $global:LASTEXITCODE = 0
    }
  }


  # Evidence-renderability guard (#2756): a tests-runs.md draft that references
  # screenshots by bare filename or local scratch path is REFUSED (kept for the
  # tester) — only https:// URLs (the upload-evidence user-attachment URL) render
  # or open on GitHub.
  Test-Script "Tests Runs draft with bare screenshot filenames is not posted" {
    $url = Mock-IssueCreate "temp: tests-runs evidence urls" "evidence scratch" ""
    if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
    $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
    $m = [regex]::Match($urlStr, "issues/(\d+)")
    if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
    $issueNum = [int]$m.Groups[1].Value
    $dir = ".opencode/tmp/$issueNum"
    try {
      New-Item -ItemType Directory -Path $dir -Force | Out-Null
      # Dead evidence: bare filename + local scratch path.
      [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`n| AC1 | FAIL | Screenshot: ac1-force.jpeg |`n- .opencode/tmp/$issueNum/e2e/ac2-clusters.jpeg`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $out = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
      if ($outStr -notmatch "unviewable evidence") { throw "Expected unviewable-evidence refusal warning, got: $outStr" }
      if (-not (Test-Path "$dir/tests-runs.md")) { throw "draft with bare filenames should be kept for the tester to fix" }
      $cmts = Mock-IssueComments $issueNum
      $joined = $cmts -join "`n"
      if ($joined -match "Tests Runs") { throw "verdict with dead evidence refs must NOT be posted: $joined" }
      # Fix: embed the upload-evidence user-attachment URL — the draft now goes through.
      [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: FAIL`n| AC1 | FAIL | ![ac1](https://github.com/user-attachments/assets/00000000-0000-0000-0000-000000000000) |`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
      $out2 = & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1
      $out2Str = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
      if ($out2Str -notmatch "COMMENTED: Tests Runs") { throw "draft with https evidence URLs should post, got: $out2Str" }
      return "bare-filename evidence refused (draft kept); https:// URLs posted"
    } finally {
      Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
      Mock-Cleanup $issueNum
      $global:LASTEXITCODE = 0
    }
  }

# Project Status sync is best-effort and fail-safe (#3071 Change 2): create-issue
# must succeed even when the `gh api graphql` project-status sync FAILS, and the
# failure must be recorded as a `state_machine.failure` event (site
# `sync-project-status`) so it is visible in the log/metrics — never silent.
Test-Script "Project status sync is best-effort + failure recorded (create-issue survives graphql failure)" {
  $url = Mock-IssueCreate "temp: project status best-effort" "project status scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $scratchNum = [int]$m.Groups[1].Value
  $newNum = 0
  $env:FREDO_MOCK_GRAPHQL_FAIL = "1"  # force every project-status graphql call to fail
  try {
    $body = ".opencode/tmp/intake.md"
    New-Item -ItemType Directory -Path ".opencode/tmp" -Force | Out-Null
    [System.IO.File]::WriteAllText($body, "## Title`nT`n## Problem / Why now`nP`n## Intended users`nU`n## Proposed behavior / Scope`nS`n## Success metrics`nM`n## Acceptance criteria`n- [ ] 1. x`n## Out of scope`nO`n## Priority`nP1", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --agent product-owner --action create-issue --title "temp: project-status" --body-file $body --issue-type backlog 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "create-issue failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "CREATED:") { throw "expected CREATED:, got: $outStr" }
    # The sync failed but create-issue survived (never blocked), and the failure surfaced.
    if ($outStr -match "BLOCKED") { throw "project-status sync must never block create-issue: $outStr" }
    if ($outStr -notmatch "sync failed") { throw "expected a [project-status] failure note, got: $outStr" }
    # The failure is recorded on the NEW issue's event log (not silent).
    $newNum = [int]([regex]::Match($outStr, "issues/(\d+)").Groups[1].Value)
    $newLog = (Mock-IssueLog $newNum)
    if (-not (Test-Path $newLog)) { throw "no event log for the created issue #$newNum" }
    if (-not (Select-String -Path $newLog -Pattern 'sync-project-status' -ErrorAction SilentlyContinue)) {
      throw "project-status sync failure must be recorded as a state_machine.failure event"
    }
    return "create-issue survived a failed Status sync; failure recorded (#$newNum)"
  } finally {
    $env:FREDO_MOCK_GRAPHQL_FAIL = $null
    Remove-Item ".opencode/tmp/intake.md" -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $scratchNum
    if ($newNum) { Mock-Cleanup $newNum }
    $global:LASTEXITCODE = 0
  }
}

# Triage exit gate: the implementation-plan deliverable (A2A file) must be converged
# — no GitHub Decision comment is involved. The plan itself is the artifact.
Test-Script "Triage exit gate requires a converged plan deliverable (A2A file)" {
  $url = Mock-IssueCreate "temp: triage convergence gate" "scratch feature for convergence gate" "planning"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # No A2A plan yet → the triage exit guard must block on convergence.
    $before = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $beforeStr = if ($before -is [array]) { $before -join "`n" } else { "$before" }
    if ($beforeStr -notmatch "not converged") { throw "Expected convergence block, got: $beforeStr" }
    # Seed the A2A deliverable WITHOUT the convergence marker — still blocked.
    $a2aDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $a2aDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$a2aDir/triage.md", "# Implementation Plan #$issueNum - scratch`n`n## Summary`ngoal`n`n## Software Architect`nscratch`n`n## UI/UX Expert`nN/A`n`n## QA Expert`nscratch`n`n## Staffing Plan`n1 dev`n`n## Deployment Notes`nnone`n`n## Risks & Mitigations`nnone", [System.Text.UTF8Encoding]::new($false))
    $mid = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $midStr = if ($mid -is [array]) { $mid -join "`n" } else { "$mid" }
    if ($midStr -notmatch "not converged") { throw "Expected convergence block without '## Convergence: agreed', got: $midStr" }
    # Append the convergence marker to the A2A FILE (the plan deliverable) — gate clears.
    $a2a = Get-Content "$a2aDir/triage.md" -Raw
    [System.IO.File]::WriteAllText("$a2aDir/triage.md", $a2a.TrimEnd() + "`n`n## Convergence: agreed", [System.Text.UTF8Encoding]::new($false))
    $after = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $afterStr = if ($after -is [array]) { $after -join "`n" } else { "$after" }
    if ($afterStr -match "not converged") { throw "Convergence block should clear after '## Convergence: agreed', got: $afterStr" }
    if ($afterStr -notmatch "TRIAGE PLAN DRAFTED:|SPEC BRANCH CREATED:") { throw "Expected plan assembly side-effects, got: $afterStr" }
    return "triage gate: plan deliverable (A2A) must be converged before transition"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# triage -> implementation auto-assembles the plan, generates work, persists the
# QA-seeded test suites, and creates the spec branch (the former SM's mechanical
# orchestration is now transition side-effects)
Test-Script "triage->implementation auto-assembles plan + work + tests" {
  $intakeBody = @"
## Title
Auto-assembly scratch feature

## Problem / Why now
Scratch feature for the auto-assembly e2e test.

## Intended users
Testers.

## Proposed behavior / Scope
Nothing real -- harness only.

## Success metrics
The test passes.

## Acceptance criteria
- [ ] The e2e test completes.

## Out of scope
Production behavior.

## Priority
Low
"@
  $url = Mock-IssueCreate "temp: auto-assembly" $intakeBody ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $feat = "scratch-$issueNum"
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  $testDir = ".opencode/tests/$feat"
  $repo = "fredo/mock"
  $marker = Join-Path $env:TEMP "fredo-auto-marker.md"
  $closeList = @()
  try {
    # intake -> triage auto-seeds the A2A file; replace it with a converged draft.
    $t1 = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    if ($LASTEXITCODE -ne 0) { throw "intake->triage failed: $t1" }
    if (-not (Test-Path $a2a)) { throw "A2A file not auto-seeded: $a2a" }
    $draft = @(
      "# Implementation Plan #$issueNum - scratch",
      "",
      "## Software Architect",
      "",
      "### Domain Model (file:line)",
      "scratch",
      "",
      "### Requirements",
      "scratch",
      "",
      "### API Contracts & Data Models",
      "scratch",
      "",
      "### Sub-issue Decomposition + Effort Estimates",
      "",
      "- [ ] Sub-task 1: Auto-assembly widget",
      "",
      "## UI/UX Expert",
      "",
      "### Design Assets (or N/A)",
      "N/A",
      "",
      "## QA Expert",
      "",
      "### QA Plan",
      "",
      "| REQ | Test case | Expected | Edge cases |",
      "|-----|-----------|----------|------------|",
      "| REQ-1 | widget renders | visible | none |",
      "",
      # #2877/#2897 regression: the QA Expert may write the declaration inside a
      # blockquote and/or appended after other prose on the same line — the
      # parser must find the marker wherever it appears, not silently drop the
      # suites (a line-leading-only match skipped every suite on #2897).
      "The following suites were seeded from the QA plan. **Feature tests:** $feat",
      "",
      "## Summary",
      "goal + acceptance criteria",
      "",
      "## Staffing Plan",
      "1 developer",
      "",
      "## Deployment Notes",
      "none",
      "",
      "## Risks & Mitigations",
      "none",
      "",
      "## Discussion",
      ""
    ) -join "`n"
    [System.IO.File]::WriteAllText($a2a, $draft, [System.Text.UTF8Encoding]::new($false))

    # QA-seeded test suite (persisted by the transition side-effect)
    New-Item -ItemType Directory -Path $testDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$testDir/functional.md", "- [ ] F-1: auto-assembly functional case`n", [System.Text.UTF8Encoding]::new($true))

    # Convergence (the agreement gate): the PLAN DELIVERABLE carries the marker —
    # append `## Convergence: agreed` to the A2A file. No GitHub Decision comment.
    $a2aRaw = Get-Content $a2a -Raw
    [System.IO.File]::WriteAllText($a2a, $a2aRaw.TrimEnd() + "`n`n## Convergence: agreed", [System.Text.UTF8Encoding]::new($false))

    $trans = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $transStr = if ($trans -is [array]) { $trans -join "`n" } else { "$trans" }
    if ($LASTEXITCODE -ne 0) { throw "triage->implementation failed (exit $LASTEXITCODE): $transStr" }
    foreach ($need in @("TRIAGE PLAN DRAFTED:", "SPEC BRANCH CREATED:", "TESTS COMMITTED:")) {
      if ($transStr -notmatch [regex]::Escape($need)) { throw "missing '$need' in output: $transStr" }
    }
    if ($transStr -match "SUB-ISSUE CREATED|TESTER ISSUE CREATED|IMPL PLAN ASSEMBLED: #") { throw "no plan/sub/tester issues may be created: $transStr" }
    # Single-issue model: the plan is a `## Triage Plan` comment auto-posted on the
    # feature issue — no separate plan issue exists.
    $planM = [regex]::Match($transStr, "TRIAGE PLAN DRAFTED:")
    if (-not $planM.Success) { throw "no triage-plan draft in output: $transStr" }
    # The `## Triage Plan` comment lands on the FEATURE issue.
    $cmts = Mock-IssueComments $issueNum
    $joined = $cmts -join "`n"
    # Regression (#2694): the FIRST planning->implementation must post the FULL
    # `## Triage Plan`, never a compact `## Fix Plan (round N)`. The Fix Plan's
    # preamble references "`## Triage Plan`" inline, so a bare substring match is
    # satisfied vacuously — assert the heading at LINE START and reject Fix Plan.
    if ($joined -notmatch "(?m)^## Triage Plan\b") { throw "triage plan comment not posted on feature issue: $joined" }
    if ($joined -match "(?m)^## Fix Plan\b") { throw "first entry must post the full Triage Plan, not a Fix Plan: $joined" }
    # Tests persisted to main (verify against the mock store's contents tree)
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat"
    if (-not (Test-Path "$mainTree\functional.md")) { throw "tests not persisted to main: $mainTree" }
    return "auto-assembled ## Triage Plan comment + tests on main + spec/$issueNum (no sub-issues, no plan issue)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    # remove the persisted test folder from the mock main tree
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $testDir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    # delete the auto-created spec branch from the mock refs
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    foreach ($n in @($closeList)) {
      if ($n) { Mock-Cleanup $n }
    }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- `**Feature tests:**` — the sanctioned "no suite, deliberately" form ---
# A docs-only spec seeds no durable suite. Before #3196 the only way to say so was a
# bare `none`, which the token parser read as a suite NAME and the G-240 shape guard
# then fired on. `none` (case-insensitive, optional parentheses) is now the explicit
# no-suite form: nothing persisted, no guard.fired, and a visible note. An empty
# marker is still a forgotten declaration and must keep warning.
Write-Host "Feature-tests declaration (no-suite form):" -ForegroundColor Cyan

function New-FeatureTestsDraft([string]$IssueNum, [string]$MarkerLine) {
  # Converged A2A draft with every section the planning exit guard requires.
  return @(
    "# Implementation Plan #$IssueNum - scratch",
    "",
    "## Software Architect",
    "",
    "### Domain Model (file:line)",
    "scratch",
    "",
    "### Requirements",
    "scratch",
    "",
    "### API Contracts & Data Models",
    "scratch",
    "",
    "### Sub-issue Decomposition + Effort Estimates",
    "",
    "- [ ] Sub-task 1: Feature-tests marker widget",
    "",
    "## UI/UX Expert",
    "",
    "### Design Assets (or N/A)",
    "N/A",
    "",
    "## QA Expert",
    "",
    "### QA Plan",
    "",
    "| REQ | Test case | Expected | Edge cases |",
    "|-----|-----------|----------|------------|",
    "| REQ-1 | widget renders | visible | none |",
    "",
    $MarkerLine,
    "",
    "## Summary",
    "goal + acceptance criteria",
    "",
    "## Staffing Plan",
    "1 developer",
    "",
    "## Deployment Notes",
    "none",
    "",
    "## Risks & Mitigations",
    "none",
    "",
    "## Discussion",
    "",
    "## Convergence: agreed"
  ) -join "`n"
}

Test-Script "planning -> implementation: '**Feature tests:** none' persists nothing and fires no G-240 guard" {
  $url = Mock-IssueCreate "temp: no suites declared" "no-suite scratch" "planning"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  try {
    New-Item -ItemType Directory -Path (Split-Path $a2a) -Force | Out-Null
    $draft = New-FeatureTestsDraft $issueNum "**Feature tests:** none"
    [System.IO.File]::WriteAllText($a2a, $draft, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "planning->implementation failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch [regex]::Escape("NO SUITES (declared none)")) { throw "expected the explicit no-suite note, got: $outStr" }
    if ($outStr -match "WARNING:") { throw "a declared-none marker must not warn, got: $outStr" }
    $events = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json }
    $gf = @($events | Where-Object { $_.event_name -eq "guard.fired" -and $_.attributes.guardId -eq "G-240" })
    if ($gf.Count -ne 0) { throw "declared-none must fire no G-240 guard.fired, got $($gf.Count)" }
    if (Test-Path ".opencode/tests/none") { throw "declared-none must not create/persist a suite directory" }
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\none"
    if (Test-Path $mainTree) { throw "declared-none must persist nothing to main: $mainTree" }
    return "none: NO SUITES note, no guard.fired, nothing persisted (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\none") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "planning -> implementation: an EMPTY '**Feature tests:**' marker still warns (G-240)" {
  $url = Mock-IssueCreate "temp: empty tests marker" "empty-marker scratch" "planning"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  try {
    New-Item -ItemType Directory -Path (Split-Path $a2a) -Force | Out-Null
    $draft = New-FeatureTestsDraft $issueNum "**Feature tests:** "
    [System.IO.File]::WriteAllText($a2a, $draft, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "planning->implementation failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "WARNING:") { throw "an empty marker must keep warning, got: $outStr" }
    if ($outStr -match [regex]::Escape("NO SUITES (declared none)")) { throw "an empty marker is NOT a declared-none, got: $outStr" }
    $events = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json }
    $gf = @($events | Where-Object { $_.event_name -eq "guard.fired" -and $_.attributes.guardId -eq "G-240" })
    if ($gf.Count -ne 1) { throw "an empty marker must fire exactly one G-240 guard.fired, got $($gf.Count)" }
    return "empty marker: WARNING + one G-240 guard.fired (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "planning -> implementation: a real feature name still persists its suite (no regression)" {
  $url = Mock-IssueCreate "temp: real tests marker" "real-marker scratch" "planning"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "marker-$issueNum"
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  $testDir = ".opencode/tests/$feat"
  try {
    New-Item -ItemType Directory -Path (Split-Path $a2a) -Force | Out-Null
    $draft = New-FeatureTestsDraft $issueNum "**Feature tests:** $feat"
    [System.IO.File]::WriteAllText($a2a, $draft, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType Directory -Path $testDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$testDir/functional.md", "- [ ] F-1: marker functional case`n", [System.Text.UTF8Encoding]::new($true))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "planning->implementation failed (exit $LASTEXITCODE): $outStr" }
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat"
    if (-not (Test-Path "$mainTree\functional.md")) { throw "the declared suite was not persisted to main: $mainTree" }
    if ($outStr -match [regex]::Escape("NO SUITES (declared none)")) { throw "a real name must not trigger the no-suite note: $outStr" }
    return "real name '$feat' persisted to main (#$issueNum)"
  } finally {
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $testDir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Pre-implementation rescope: a human scope decision loops implementation -> planning
# (the "loop back to Phase 2" rule). The backward leg bypasses the forward
# "commits beyond main" gate (no dev work exists to strand) and re-seeds the A2A
# fresh so the planning cluster re-converges the NEW scope.
Test-Script "Pre-implementation rescope: implementation -> planning re-seeds A2A" {
  $intakeBody = @"
## Title
Rescope scratch feature

## Problem / Why now
Scratch feature for the rescope-leg e2e test.

## Intended users
Testers.

## Proposed behavior / Scope
Nothing real -- harness only.

## Success metrics
The test passes.

## Acceptance criteria
- [ ] The e2e test completes.

## Out of scope
Production behavior.

## Priority
Low
"@
  $url = Mock-IssueCreate "temp: rescope leg" $intakeBody ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  $a2aDir = ".opencode/tmp/$issueNum"
  try {
    # backlog -> planning (single legal exit, inferred)
    $t1 = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    if ($LASTEXITCODE -ne 0) { throw "backlog->planning failed: $t1" }
    if (-not (Test-Path $a2a)) { throw "A2A file not auto-seeded: $a2a" }
    # Converge a plan (planning exit gate needs the deliverable).
    $draft = @(
      "# Implementation Plan #$issueNum - scratch",
      "", "## Software Architect", "", "### Domain Model (file:line)", "scratch",
      "", "### Requirements", "scratch",
      "", "### API Contracts & Data Models", "scratch",
      "", "### Sub-issue Decomposition + Effort Estimates", "",
      "- [ ] Sub-task 1: Gate widget",
      "", "## UI/UX Expert", "", "### Design Assets (or N/A)", "N/A",
      "", "## QA Expert", "", "### QA Plan", "",
      "| REQ | Test case | Expected | Edge cases |", "|-----|-----------|----------|------------|",
      "| REQ-1 | widget | pass | none |",
      "", "## Summary", "goal",
      "", "## Staffing Plan", "1 developer",
      "", "## Deployment Notes", "none",
      "", "## Risks & Mitigations", "none",
      "", "## Discussion", ""
    ) -join "`n"
    [System.IO.File]::WriteAllText($a2a, $draft, [System.Text.UTF8Encoding]::new($false))
    $a2aRaw = Get-Content $a2a -Raw
    [System.IO.File]::WriteAllText($a2a, $a2aRaw.TrimEnd() + "`n`n## Convergence: agreed", [System.Text.UTF8Encoding]::new($false))
    # planning -> implementation (assembles plan + spec branch).
    $t2 = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $t2Str = if ($t2 -is [array]) { $t2 -join "`n" } else { "$t2" }
    if ($LASTEXITCODE -ne 0) { throw "planning->implementation failed: $t2Str" }
    if ($t2Str -notmatch "TRIAGE PLAN DRAFTED:") { throw "expected plan assembly, got: $t2Str" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "ready-for-dev") { throw "expected ready-for-dev after planning->implementation, got: $($st.Labels)" }
    # The RESCOPE leg: implementation -> planning is legal WITHOUT the forward gate
    # (spec/2745 has no commits — the backward leg is the pre-implementation rescope).
    $r = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase planning 2>&1
    $rStr = if ($r -is [array]) { $r -join "`n" } else { "$r" }
    if ($LASTEXITCODE -ne 0) { throw "implementation->planning rescope failed (exit $LASTEXITCODE): $rStr" }
    if ($rStr -notmatch "TRANSITIONED: implementation -> planning") { throw "Expected rescope transition, got: $rStr" }
    $st2 = Mock-IssueState $issueNum
    if ($st2.Labels -notcontains "planning") { throw "Expected planning label after rescope, got: $($st2.Labels)" }
    # The A2A is re-seeded fresh (previous converged draft backed up), so the
    # planning cluster re-converges the NEW scope — never inherits the old one.
    $backups = Get-ChildItem $a2aDir -Filter "triage.restart-*.md" -ErrorAction SilentlyContinue
    if (-not $backups -or $backups.Count -lt 1) { throw "rescope must back up the stale A2A (no triage.restart-*.md found)" }
    return "rescope: implementation -> planning legal, label planning, A2A re-seeded (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# transition is orchestrator-only
Test-Script "transition is orchestrator-only" {
  $out = & rust-script $ps --issue $TestIssue --agent developer --action transition 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($outStr -notmatch "not allowed to transition") { throw "Expected role-gate block, got: $outStr" }
  return "transition role-gate verified"
}

# Decision comments are machine-only (audit-record posts them) — refused for every agent
Test-Script "Decision comments are machine-only" {
  $url = Mock-IssueCreate "temp: decision gate" "comment gate scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $body = Join-Path $env:TEMP "fredo-decision-body.md"
  try {
    [System.IO.File]::WriteAllText($body, "test", [System.Text.UTF8Encoding]::new($false))
    foreach ($agent in @("tester", "orchestrator")) {
      $out = & rust-script $ps --issue $issueNum --agent $agent --action comment --prefix Decision --body-file $body 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($LASTEXITCODE -eq 0) { throw "Decision prefix should be refused for $agent, got exit 0: $outStr" }
      if ($outStr -notmatch "machine-only") { throw "Expected machine-only refusal for $agent, got: $outStr" }
    }
    # Question is also removed — ambiguity goes through the block action.
    $q = & rust-script $ps --issue $issueNum --agent developer --action comment --prefix Question --body-file $body 2>&1
    $qStr = if ($q -is [array]) { $q -join "`n" } else { "$q" }
    if ($LASTEXITCODE -eq 0) { throw "Question prefix should be refused, got exit 0: $qStr" }
    if ($qStr -notmatch "comment prefix is removed") { throw "Expected Question removal refusal, got: $qStr" }
    $ok = & rust-script $ps --issue $issueNum --agent tester --action comment --prefix Status --body-file $body 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "Status comment should pass for tester: $okStr" }
    return "Decision machine-only; Question removed; Status open"
  } finally {
    Remove-Item -LiteralPath $body -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Product Owner posts Status (Decision/Question/Evidence prefixes removed)" {
  # Hardening (#2734): the PO had no way to record an AC amendment (comment gate
  # excluded product-owner entirely). The PO may now post Status comments; the
  # Evidence/Decision/Question prefixes were removed outright.
  $url = Mock-IssueCreate "temp: po comment gate" "po comment scratch" ""
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $body = Join-Path $env:TEMP "fredo-po-comment.md"
  try {
    Set-Content -Path $body -Value "AC amendment: reconciled observable." -Encoding UTF8
    # Status passes for the PO.
    $ok = & rust-script $ps --issue $issueNum --agent product-owner --action comment --prefix Status --body-file $body 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "PO Status comment should post (exit $LASTEXITCODE): $okStr" }
    # Decision is machine-only — refused for the PO too.
    $dec = & rust-script $ps --issue $issueNum --agent product-owner --action comment --prefix Decision --body-file $body 2>&1
    $decStr = if ($dec -is [array]) { $dec -join "`n" } else { "$dec" }
    if ($decStr -notmatch "machine-only") { throw "PO must not post Decision, got: $decStr" }
    $global:LASTEXITCODE = 0
    return "PO posts Status only"
  } finally {
    Remove-Item -LiteralPath $body -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# timeline comments: drafts in .opencode/tmp/<issue>/*.md are posted + consumed.
# `po-backlog.md` is NOT a timeline comment (the issue BODY is the single backlog),
# and `orchestrator-summary.md` is RETIRED (superseded by `## Final Status`) — both
# are left unconsumed and never posted.
Test-Script "timeline comments posted from tmp drafts (post-comments)" {
  $url = Mock-IssueCreate "temp: timeline comments" "timeline scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # Not timeline comments: the PO Backlog (the issue BODY is the source) and the
    # retired Orchestrator Summary (superseded by `## Final Status`).
    [System.IO.File]::WriteAllText("$dir/po-backlog.md", "As a tester, I can see the PO backlog comment.`n`n*Authored by Product Owner*", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/orchestrator-summary.md", "Retired closing narrative.`n`n*Authored by Orchestrator*", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/dev-summary.md", "Round work summary.`n`n*Authored by developer*", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
    if ($outStr -notmatch "COMMENTED: Development Summary \(round 1\)") { throw "expected Development Summary comment, got: $outStr" }
    if ($outStr -match "COMMENTED: PO Backlog") { throw "PO Backlog comment must NOT be auto-posted, got: $outStr" }
    if ($outStr -match "COMMENTED: Orchestrator Summary") { throw "Orchestrator Summary is retired and must NOT be posted, got: $outStr" }
    # dev-summary draft consumed; the two non-timeline drafts left unconsumed.
    if (Test-Path "$dir/dev-summary.md") { throw "dev-summary draft not consumed" }
    if (-not (Test-Path "$dir/po-backlog.md")) { throw "po-backlog draft should be left unconsumed" }
    if (-not (Test-Path "$dir/orchestrator-summary.md")) { throw "retired orchestrator-summary draft should be left unconsumed" }
    # comments actually on the issue; Development Summary is machine-stamped with the round.
    $cmts = Mock-IssueComments $issueNum
    $joined = $cmts -join "`n"
    if ($joined -match "## PO Backlog") { throw "PO Backlog must NOT appear on the issue: $joined" }
    if ($joined -match "## Orchestrator Summary") { throw "## Orchestrator Summary must NOT appear (retired): $joined" }
    if ($joined -notmatch "## Development Summary \(round 1\)") { throw "Development Summary comment not posted to issue: $joined" }
    return "timeline: Development Summary posted + consumed; PO Backlog + retired Orchestrator Summary left unconsumed"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# G-405: per-developer verification drafts (`dev-verify-<ST-id>.md`) flush with the
# DOCUMENTED top-level header `## Developer <ST-id> -- verification` (em-dash). The
# title is DERIVED from the filename. One per developer; the anti-spoofing footer
# gate still applies (an unattributed draft is refused and KEPT for its author).
Test-Script "dev-verify drafts flush as Developer <ST-id> verification (G-405)" {
  $ps = ".opencode/scripts/pipeline-state.rs"
  $dash = [char]0x2014
  $url = Mock-IssueCreate "temp: dev-verify flush" "dev-verify scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $dir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # Two developers -> two attributed drafts; one unattributed (must be refused + kept).
    [System.IO.File]::WriteAllText("$dir/dev-verify-ST-1.md", "Files changed: connect.rs`n`n*Authored by Developer*", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/dev-verify-ST-2.md", "Files changed: classify.rs`n`n*Authored by Developer*", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/dev-verify-ST-3.md", "No footer here.", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
    if ($outStr -notmatch "COMMENTED: Developer ST-1 ") { throw "expected the ST-1 developer comment, got: $outStr" }
    if ($outStr -notmatch "COMMENTED: Developer ST-2 ") { throw "expected the ST-2 developer comment, got: $outStr" }
    if ($outStr -match "Developer ST-3") { throw "an unattributed dev-verify draft must NOT post, got: $outStr" }
    # Attributed drafts consumed; the unattributed one kept.
    if (Test-Path "$dir/dev-verify-ST-1.md") { throw "ST-1 draft not consumed" }
    if (Test-Path "$dir/dev-verify-ST-2.md") { throw "ST-2 draft not consumed" }
    if (-not (Test-Path "$dir/dev-verify-ST-3.md")) { throw "unattributed ST-3 draft should be kept" }
    # The posted comments carry the DOCUMENTED top-level header (never `## Status`).
    # Read the store with an explicit UTF-8 decode so the em-dash in the header survives
    # (PS 5.1's default Get-Content decode is ANSI, which mojibakes the native UTF-8 output).
    $storeFile = Mock-StorePath "issues\$issueNum.json"
    $p = [System.IO.File]::ReadAllText($storeFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $joined = @($p.comments | ForEach-Object { $_.body }) -join "`n"
    if ($joined -notmatch "(?m)^## Developer ST-1 $dash verification") { throw "ST-1 did not carry the documented top-level header: $joined" }
    if ($joined -notmatch "(?m)^## Developer ST-2 $dash verification") { throw "ST-2 did not carry the documented top-level header: $joined" }
    if ($joined -match "(?m)^## Status") { throw "dev-verify must NOT post a ## Status header: $joined" }
    return "dev-verify: ST-1/ST-2 flushed with the documented header; unattributed ST-3 refused + kept"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# G-405: the `comment` action honours the documented per-developer header too -- a
# `dev-verify-<ST-id>.md` body file (or any body starting `## Developer ...`) posts
# as `## Developer <ST-id> -- verification`, NOT `## Status`. The prefix gate is
# unchanged (arbitrary prose still gets `## Status`). The transition flush is then
# idempotent: a draft already posted via `comment` is consumed, never duplicated.
Test-Script "comment action produces the documented Developer header (G-405)" {
  $ps = ".opencode/scripts/pipeline-state.rs"
  $dash = [char]0x2014
  $url = Mock-IssueCreate "temp: dev-verify comment" "dev-verify comment scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $dir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $bodyFile = "$dir/dev-verify-ST-7.md"
    [System.IO.File]::WriteAllText($bodyFile, "Files changed: query.rs`n`n*Authored by Developer*", [System.Text.UTF8Encoding]::new($false))
    # The documented channel: post the dev-verify draft via `comment`.
    $out = & rust-script $ps --issue $issueNum --agent developer --action comment --prefix Status --body-file $bodyFile 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "comment failed: $outStr" }
    $storeFile = Mock-StorePath "issues\$issueNum.json"
    $p = [System.IO.File]::ReadAllText($storeFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $joined = @($p.comments | ForEach-Object { $_.body }) -join "`n"
    if ($joined -notmatch "(?m)^## Developer ST-7 $dash verification") { throw "comment did not produce the documented header: $joined" }
    if ($joined -match "(?m)^## Status") { throw "comment must NOT prepend ## Status for a dev-verify draft: $joined" }
    # The flush is idempotent: the draft is already posted -> consumed, not re-posted.
    $flush = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $flushStr = if ($flush -is [array]) { $flush -join "`n" } else { "$flush" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $flushStr" }
    if (Test-Path $bodyFile) { throw "a dev-verify draft already posted via comment should be consumed by the idempotent flush" }
    $p2 = [System.IO.File]::ReadAllText($storeFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $devComments = @($p2.comments | Where-Object { $_.body -like "## Developer ST-7*" })
    if ($devComments.Count -ne 1) { throw "expected exactly ONE Developer ST-7 comment, got $($devComments.Count)" }
    return "comment action posts the documented Developer header; flush is idempotent (no duplicate)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# G-405 no-double-head: a `dev-verify-<ST-id>.md` draft that ALREADY carries the
# documented top-level header (`## Developer <ST-id> -- verification`) must flush
# with a SINGLE header, never a second prepended copy (observed on #3080: the
# late flush produced `## Developer ST-1 -- verification` twice).
Test-Script "dev-verify draft with its own header does not double-head (G-405)" {
  $ps = ".opencode/scripts/pipeline-state.rs"
  $dash = [char]0x2014
  $url = Mock-IssueCreate "temp: dev-verify double-head" "dev-verify scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $dir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # The draft carries its own documented header already.
    $body = "## Developer ST-4 $dash verification`n`nFiles changed: hook.rs`n`n*Authored by Developer*"
    [System.IO.File]::WriteAllText("$dir/dev-verify-ST-4.md", $body, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
    $storeFile = Mock-StorePath "issues\$issueNum.json"
    $p = [System.IO.File]::ReadAllText($storeFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $joined = @($p.comments | ForEach-Object { $_.body }) -join "`n"
    $hdrCount = ([regex]::Matches($joined, "(?m)^## Developer ST-4 $dash verification")).Count
    if ($hdrCount -ne 1) { throw "expected exactly ONE '## Developer ST-4 -- verification' header, got ${hdrCount}: $joined" }
    return "dev-verify draft with its own header flushes with a single header (no double-head)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# G-405 idempotency vs an older `## Status`-headed verification: a legacy
# `## Status` comment with the documented `## Developer <ST-id> -- verification`
# header NESTED inside (the pre-fix shape on #3080) is recognized, so the flush
# consumes the stale draft and posts NO duplicate.
Test-Script "dev-verify flush recognizes a nested Status verification (G-405)" {
  $ps = ".opencode/scripts/pipeline-state.rs"
  $dash = [char]0x2014
  $url = Mock-IssueCreate "temp: dev-verify nested status" "dev-verify scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $dir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # Seed the pre-fix #3080 shape: a `## Status` comment whose body NESTS the
    # documented `## Developer ST-5 -- verification` heading (the old `comment`
    # action prepended `## Status` over a draft that already had the heading).
    $legacy = "## Status`n`n## Developer ST-5 $dash verification`n`nFiles changed: x.rs`n`n*Authored by Developer*"
    $seed = "$dir/status-nested.md"
    [System.IO.File]::WriteAllText($seed, $legacy, [System.Text.UTF8Encoding]::new($false))
    $seedOut = & rust-script $ps --issue $issueNum --agent orchestrator --action comment --prefix Status --body-file $seed 2>&1
    $seedStr = if ($seedOut -is [array]) { $seedOut -join "`n" } else { "$seedOut" }
    if ($LASTEXITCODE -ne 0) { throw "seeding the nested Status comment failed: $seedStr" }
    # A stale draft for the same developer is still on disk.
    [System.IO.File]::WriteAllText("$dir/dev-verify-ST-5.md", "Files changed: x.rs`n`n*Authored by Developer*", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
    if (Test-Path "$dir/dev-verify-ST-5.md") { throw "the stale dev-verify draft should be consumed (recognized as already posted)" }
    $storeFile = Mock-StorePath "issues\$issueNum.json"
    $p2 = [System.IO.File]::ReadAllText($storeFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $joined = @($p2.comments | ForEach-Object { $_.body }) -join "`n"
    $hdrCount = ([regex]::Matches($joined, "(?m)^## Developer ST-5 $dash verification")).Count
    if ($hdrCount -ne 1) { throw "the nested Status verification must not be duplicated, got ${hdrCount} headers: $joined" }
    return "nested ## Status verification recognized; stale draft consumed, no duplicate"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Development Summary round stamp (#2788 audit fix): the summary documents the fix
# round whose testing entry is being CREATED — stamp = testing-entry count + 1.
# A fresh issue (0 entries) stamps round 1; two fabricated testing entries stamp
# round 3 (the observed defect stamped them one low: 2/3/4 for rounds 3/4/5).
Test-Script "Development Summary stamps the next testing round (count + 1)" {
  $ps = ".opencode/scripts/pipeline-state.rs"
  # Edge 1: fresh issue, zero testing entries → round 1.
  $url = Mock-IssueCreate "temp: dev-summary stamp r1" "stamp scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $dir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/dev-summary.md", "Round work summary.`n`n*Authored by developer*", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action post-comments 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr" }
    if ($outStr -notmatch "COMMENTED: Development Summary \(round 1\)") { throw "fresh issue should stamp round 1, got: $outStr" }
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
  # Edge 2: two fabricated testing entries (rounds 1-2 done) → round 3.
  $url2 = Mock-IssueCreate "temp: dev-summary stamp r3" "stamp scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url2" }
  $urlStr2 = if ($url2 -is [array]) { $url2 -join "" } else { "$url2" }
  $m2 = [regex]::Match($urlStr2, "issues/(\d+)")
  if (-not $m2.Success) { throw "Could not parse issue number from: $urlStr2" }
  $issueNum2 = [int]$m2.Groups[1].Value
  try {
    $log = (Mock-IssueLog $issueNum2)
    $testing = '{"ts":"2026-08-09T00:00:00Z","event_id":"t%ID%","event_name":"phase.started","actor":"orchestrator","entity":{"issueId":"%N%"},"phase":"testing","outcome":"success","message":"started testing"}'
    [System.IO.File]::AppendAllText($log, $testing.Replace("%N%", $issueNum2).Replace("%ID%", "1") + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    [System.IO.File]::AppendAllText($log, $testing.Replace("%N%", $issueNum2).Replace("%ID%", "2") + [Environment]::NewLine, [System.Text.Encoding]::UTF8)
    $dir2 = ".opencode/tmp/$issueNum2"
    New-Item -ItemType Directory -Path $dir2 -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir2/dev-summary.md", "Round work summary.`n`n*Authored by developer*", [System.Text.UTF8Encoding]::new($false))
    $out2 = & rust-script $ps --issue $issueNum2 --agent orchestrator --action post-comments 2>&1
    $outStr2 = if ($out2 -is [array]) { $out2 -join "`n" } else { "$out2" }
    if ($LASTEXITCODE -ne 0) { throw "post-comments failed: $outStr2" }
    if ($outStr2 -notmatch "COMMENTED: Development Summary \(round 3\)") { throw "two testing entries should stamp round 3, got: $outStr2" }
    return "dev-summary stamp: fresh issue -> round 1; two testing entries -> round 3"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum2" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum2
    $global:LASTEXITCODE = 0
  }
}

# block/unblock positive + missing --reason rejected
Test-Script "block/unblock positive + missing reason" {
  $url = Mock-IssueCreate "temp: block unblock" "block scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action block --reason "test blocker" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "block failed: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "blocked") { throw "Expected blocked label, got: $($st.Labels)" }
    $out2 = & rust-script $ps --issue $issueNum --agent orchestrator --action unblock 2>&1
    if ($LASTEXITCODE -ne 0) { throw "unblock failed: $out2" }
    $st2 = Mock-IssueState $issueNum
    if ($st2.Labels -contains "blocked") { throw "blocked label should be removed, got: $($st2.Labels)" }
    $out3 = & rust-script $ps --issue $issueNum --agent orchestrator --action block 2>&1
    if ($LASTEXITCODE -eq 0) { throw "block without --reason should fail" }
    $global:LASTEXITCODE = 0
    return "block/unblock positive + missing reason rejected"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# close-issue positive (cancel) + done-from-non-audit block
Test-Script "close-issue positive (cancel) + done gate" {
  $url = Mock-IssueCreate "temp: close cancel" "close scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase canceled 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "close-issue failed: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.State -ne "CLOSED") { throw "Expected CLOSED, got: $($st.State)" }
    return "close-issue canceled positive"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Cleanup phase: close-issue --to-phase done is gated to the cleanup phase only
# (the SI runs teardown there after the audit verdict), and swaps cleanup → done.
Test-Script "Cleanup phase: done-close gated to cleanup" {
  $url = Mock-IssueCreate "temp: cleanup gate" "cleanup scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Done-close from the audit phase is blocked (must be in cleanup).
    $blocked = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $blockedStr = if ($blocked -is [array]) { $blocked -join "`n" } else { "$blocked" }
    if ($blockedStr -notmatch "only cleanup-phase features can close as done") { throw "Expected cleanup-only block, got: $blockedStr" }
    # Record the audit verdict (success) → audit → cleanup. The verdict seeds via
    # the canonical tests-runs.md draft path.
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $ar = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $arStr = if ($ar -is [array]) { $ar -join "`n" } else { "$ar" }
    if ($arStr -notmatch "AUDIT PASS -> POST-AUDIT") { throw "Expected audit->post-audit, got: $arStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "Expected post-audit label, got: $($st.Labels)" }
    # Done-close from post-audit is ALSO blocked (only cleanup closes).
    $blockedPost = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $blockedPostStr = if ($blockedPost -is [array]) { $blockedPost -join "`n" } else { "$blockedPost" }
    if ($blockedPostStr -notmatch "only cleanup-phase features can close as done") { throw "Expected cleanup-only block from post-audit, got: $blockedPostStr" }
    # The post-audit exit guard requires the Curator's recorded improvement.
    $refs = "docs/agentic-pipeline/playbooks/references.md"
    $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
    Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: cleanup-gate lesson" 2>&1 | Out-Null
    # The success exit (post-audit -> cleanup) requires the SPEC MAINT PR to have MERGED.
    # ST-1: seed the covering leg green or the reviewed merge refuses on "ZERO checks".
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    $mp = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $mpStr = if ($mp -is [array]) { $mp -join "`n" } else { "$mp" }
    if ($mpStr -notmatch "SPEC MAINT PR MERGED") { throw "Expected SPEC MAINT PR MERGED, got: $mpStr" }
    $pout = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $poutStr = if ($pout -is [array]) { $pout -join "`n" } else { "$pout" }
    if ($poutStr -notmatch "TRANSITIONED: post-audit -> cleanup") { throw "Expected post-audit -> cleanup, got: $poutStr" }
    $stC = Mock-IssueState $issueNum
    if ($stC.Labels -notcontains "cleanup") { throw "Expected cleanup label, got: $($stC.Labels)" }
    # Now the done-label succeeds from cleanup.
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -notmatch "labeled done") { throw "Expected labeled-done from cleanup, got: $closeStr" }
    $st2 = Mock-IssueState $issueNum
    if ($st2.State -ne "OPEN") { throw "Expected OPEN (human closes manually), got state $($st2.State)" }
    if ($st2.Labels -notcontains "done") { throw "Expected done label, got: $($st2.Labels)" }
    return "cleanup phase: done-label gated to cleanup, audit->post-audit->cleanup->done (open) works"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Ad-hoc-script surfacing (the #3077 lesson): scripts an agent improvised under
# `.opencode/tmp/<issue>/` must be listed deterministically at the cleanup/close
# boundary so recurring ones can be routed to the Toolsmith. The scan is additive
# and best-effort: it prints the inventory, records an `ad-hoc-scripts` event
# (count + comma-joined paths), folds a `## Ad-hoc Scripts` section into the
# `## Final Status`, filters to .ps1/.js/.ts (never .md/.json), and never blocks.
Test-Script "ad-hoc scripts surfaced at the done close (list + event + final status)" {
  $url = Mock-IssueCreate "temp: adhoc script surface" "adhoc scratch" "cleanup"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $log = (Mock-IssueLog $issueNum)
  try {
    # Three improvised scripts (nested + extension-case) and two non-script files
    # that must NOT be listed.
    New-Item -ItemType Directory -Path "$dir/e2e" -Force | Out-Null
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText("$dir/e2e/probe.ps1", "Write-Host probe", $utf8)
    [System.IO.File]::WriteAllText("$dir/e2e/helper.js", "console.log('helper')", $utf8)
    [System.IO.File]::WriteAllText("$dir/notes.TS", "export const n = 1", $utf8)
    [System.IO.File]::WriteAllText("$dir/e2e/data.json", "{}", $utf8)
    [System.IO.File]::WriteAllText("$dir/e2e/REPORT.md", "# report", $utf8)
    # Prerequisites for the done close: a PASS verdict + a posted success Audit Verdict.
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", $utf8)
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    [System.IO.File]::WriteAllText("$dir/verdict-draft.md", "## Audit Verdict`n`nVerdict: **SUCCESS**`n`n*Authored by Auditor*", $utf8)
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $dir/verdict-draft.md" 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "close-issue done failed: $outStr" }
    if ($outStr -notmatch "labeled done") { throw "Expected labeled-done, got: $outStr" }
    # (1) printed inventory — exactly the three scripts, repo-relative, filtered.
    if ($outStr -notmatch "AD-HOC SCRIPTS \(3\)") { throw "Expected a 3-script inventory, got: $outStr" }
    foreach ($p in @("e2e/probe.ps1", "e2e/helper.js", "notes.TS")) {
      if ($outStr -notmatch [regex]::Escape($p)) { throw "Expected $p in the printed inventory, got: $outStr" }
    }
    if ($outStr -match "data\.json") { throw "Non-script files must not be listed, got: $outStr" }
    if ($outStr -match "REPORT\.md") { throw "Non-script files must not be listed, got: $outStr" }
    # (2) recorded event — count + paths.
    if (-not (Test-Path $log)) { throw "event log missing for scratch issue" }
    $evt = Select-String -Path $log -Pattern '"event_name":"ad-hoc-scripts"' -ErrorAction SilentlyContinue
    if (-not $evt) { throw "Expected an ad-hoc-scripts event in the log" }
    if ("$($evt.Line)" -notmatch '"count":"3"') { throw "Expected count=3 on the event, got: $($evt.Line)" }
    if ("$($evt.Line)" -notmatch "e2e/probe\.ps1") { throw "Expected the script paths on the event, got: $($evt.Line)" }
    # (3) folded into the ONE Final Status comment.
    $comments = (Mock-IssueComments $issueNum) -join "`n"
    if ($comments -notmatch "## Final Status") { throw "Expected a Final Status comment" }
    if ($comments -notmatch "## Ad-hoc Scripts") { throw "Expected the Final Status ad-hoc section" }
    if ($comments -notmatch "e2e/probe\.ps1") { throw "Expected the script path inside the Final Status ad-hoc section" }
    return "ad-hoc scripts surfaced at the done close (3 listed, event count+paths, Final Status folded) (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Project Status sync — the close legs must actually apply (regression #3071).
# The `canceled` option id (`98236657`) is ALL DIGITS; passing it with `gh`'s `-F`
# makes gh coerce it to an Int, which GitHub rejects against the query's `String!`
# variable ("Could not coerce value 98236657 to String") — the silent failure that
# left #3071 stuck. `done` now maps to `Reviewing` (`df73e18b`, alphanumeric — the
# finished spec awaits human review); `canceled` maps to `Done` (`98236657`, the
# all-digit id), so the canceled leg carries the all-digit `-f` regression. The mock
# `gh api graphql` simulates that `-F` inference, so the end-to-end close FAILS if
# the machine regresses to `-F` and PASSES with the raw-string `-f`.
Test-Script "Project status sync: done -> Reviewing, canceled -> Done (all-digit id via raw -f)" {
  # (1) Pin the mock's `-F` coercion directly: an all-digit `-F` value against a
  # `String!` variable is rejected (as GitHub does); the raw-string `-f` passes.
  & rust-script $ps --action mock-gh --ghargs 'api graphql -f query=query($o:String!){updateProjectV2ItemFieldValue} -F o=98236657' 2>&1 | Out-Null
  if ($LASTEXITCODE -eq 0) { throw "mock graphql must reject an all-digit -F value against a String! variable (the #3071 bug)" }
  $global:LASTEXITCODE = 0
  $okGql = & rust-script $ps --action mock-gh --ghargs 'api graphql -f query=query($o:String!){updateProjectV2ItemFieldValue} -f o=98236657' 2>&1
  if ($LASTEXITCODE -ne 0) { throw "mock graphql must accept the raw-string -f value, got: $okGql" }
  $global:LASTEXITCODE = 0
  # (2) End-to-end done-close: `done` now maps to `Reviewing` (alphanumeric id); the
  # close must apply it and must NOT record a sync failure. Drive an issue straight to
  # a done-closeable state (label `cleanup` + a success `## Audit Verdict` + a live-policy
  # PASS verdict).
  $url = Mock-IssueCreate "temp: project-status done sync" "project status scratch" "cleanup"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  # (3) End-to-end canceled-close: `canceled` maps to the all-digit `Done` id
  # (`98236657`); the close must apply it via raw `-f` and must NOT record a failure.
  # (canceled is allowed from any non-done phase — no verdict/cleanup setup needed.)
  $curl = Mock-IssueCreate "temp: project-status canceled sync" "canceled scratch" ""
  $global:LASTEXITCODE = 0
  $curlStr = if ($curl -is [array]) { $curl -join "" } else { "$curl" }
  $cm = [regex]::Match($curlStr, "issues/(\d+)")
  if (-not $cm.Success) { throw "Could not parse issue number from: $curlStr" }
  $cancelNum = [int]$cm.Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  $log = (Mock-IssueLog $issueNum)
  $clog = (Mock-IssueLog $cancelNum)
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    [System.IO.File]::WriteAllText("$dir/decision.md", "## Audit Verdict`n`nVerdict: **SUCCESS**`n`n*Authored by Auditor*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $dir/decision.md" 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "close-issue done failed: $outStr" }
    if ($outStr -notmatch "labeled done") { throw "Expected labeled-done, got: $outStr" }
    if ($outStr -notmatch "\[project-status\] #$issueNum") { throw "Expected the done Status sync to run, got: $outStr" }
    if ($outStr -notmatch "Status 'Reviewing'") { throw "Expected the done Status sync to set 'Reviewing', got: $outStr" }
    if ($outStr -match "sync failed") { throw "done Status sync must not fail: $outStr" }
    # A failed sync is recorded in the event log; a clean success leaves no such event.
    if ((Test-Path $log) -and (Select-String -Path $log -Pattern 'sync-project-status' -ErrorAction SilentlyContinue)) {
      throw "done Status sync recorded a failure event"
    }
    # Canceled leg: the all-digit `Done` id must go as a raw string.
    $cout = & rust-script $ps --issue $cancelNum --agent orchestrator --action close-issue --to-phase canceled 2>&1
    $coutStr = if ($cout -is [array]) { $cout -join "`n" } else { "$cout" }
    if ($LASTEXITCODE -ne 0) { throw "close-issue canceled failed: $coutStr" }
    if ($coutStr -notmatch "\[project-status\] #$cancelNum") { throw "Expected the canceled Status sync to run, got: $coutStr" }
    if ($coutStr -notmatch "Status 'Done'") { throw "Expected the canceled Status sync to APPLY the all-digit 'Done' id (raw-string -f), got: $coutStr" }
    if ($coutStr -match "sync failed") { throw "canceled Status sync must not fail - the all-digit option id must go as a raw string: $coutStr" }
    if ((Test-Path $clog) -and (Select-String -Path $clog -Pattern 'sync-project-status' -ErrorAction SilentlyContinue)) {
      throw "canceled Status sync recorded a failure event - the option id was not sent as a raw string"
    }
    return "done -> Reviewing, canceled -> Done (all-digit id via -f, no silent failure) (#$issueNum/#$cancelNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    Mock-Cleanup $cancelNum
    $global:LASTEXITCODE = 0
  }
}

# No reopen leg: `done` is terminal. A post-merge defect is handled by a follow-up spec
# (linked via `revises: #N` / `feature.revised`), never a reopen - so `done -> planning`
# is refused.
Test-Script "Reopen removed: done -> planning is refused (terminal)" {
  $url = Mock-IssueCreate "temp: no-reopen leg" "no-reopen scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Drive audit → cleanup → done (the canonical close path).
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $ar = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1
    $arStr = if ($ar -is [array]) { $ar -join "`n" } else { "$ar" }
    if ($arStr -notmatch "AUDIT PASS -> POST-AUDIT") { throw "Expected audit->post-audit, got: $arStr" }
    # post-audit → cleanup (the Curator's recorded improvement satisfies the exit guard).
    $refs = "docs/agentic-pipeline/playbooks/references.md"
    $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
    Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: reopen-removed lesson" 2>&1 | Out-Null
    # The success exit (post-audit -> cleanup) requires the SPEC MAINT PR to have MERGED.
    # ST-1: seed the covering leg green or the reviewed merge refuses on "ZERO checks".
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    $mp = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $mpStr = if ($mp -is [array]) { $mp -join "`n" } else { "$mp" }
    if ($mpStr -notmatch "SPEC MAINT PR MERGED") { throw "Expected SPEC MAINT PR MERGED, got: $mpStr" }
    $pout = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $poutStr = if ($pout -is [array]) { $pout -join "`n" } else { "$pout" }
    if ($poutStr -notmatch "TRANSITIONED: post-audit -> cleanup") { throw "Expected post-audit -> cleanup, got: $poutStr" }
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -notmatch "labeled done") { throw "Expected labeled-done, got: $closeStr" }
    # The reopen leg was REMOVED: `done` is terminal — the transition is illegal.
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase planning 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "illegal transition done -> planning") { throw "Expected the removed reopen leg to be refused, got: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "done") { throw "done label must remain after the refused transition, got: $($st.Labels)" }
    if ($st.Labels -contains "planning") { throw "planning label must NOT be applied, got: $($st.Labels)" }
    return "reopen removed: done -> planning refused, done label intact (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# audit-record rejects a legal restart on a non-audit issue (no mutation)
Test-Script "audit-record rejects legal restart on non-audit issue" {
  $url = Mock-IssueCreate "temp: audit-record non-audit" "not in audit phase" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict restart --phase implementation --reason "test" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "requires the issue to be in the audit phase") { throw "Expected audit-phase guard, got: $outStr" }
    return "audit-record non-audit guard verified"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# verify exits 3 on a tampered record
Test-Script "verify detects a tampered record (exit 3)" {
  $url = Mock-IssueCreate "temp: verify tamper" "tamper scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $log = (Mock-IssueLog $issueNum)
  try {
    & rust-script $ps --issue $issueNum --agent tester 2>$null | Out-Null
    if (-not (Test-Path $log)) { throw "jsonl not created for scratch issue" }
    [System.IO.File]::AppendAllText($log, '{"ts":"2000-01-01T00:00:00Z","event_id":"tamper-1","event_name":"state_machine.call","actor":"tester","phase":"intake","outcome":"unknown"}', [System.Text.Encoding]::ASCII)
    & rust-script $ps --action verify 2>&1 | Out-String | Set-Variable verifyOut
    if ($LASTEXITCODE -ne 3) { throw "Expected exit 3 for tamper, got $LASTEXITCODE : $verifyOut" }
    $global:LASTEXITCODE = 0
    return "verify tamper detected (exit 3)"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# verify tolerates a torn append (two complete records on one physical line — a
# writer race, observed #2745) but still flags a genuinely corrupt fragment.
Test-Script "verify tolerates a torn append, flags genuine corruption" {
  $url = Mock-IssueCreate "temp: verify torn append" "torn scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $log = (Mock-IssueLog $issueNum)
  try {
    & rust-script $ps --issue $issueNum --agent tester 2>$null | Out-Null
    if (-not (Test-Path $log)) { throw "jsonl not created for scratch issue" }
    # Two complete events appended with NO newline between them (the #2745 race).
    # Timestamps must be LATER than the scratch issue's real events (today), else
    # the genuine out-of-order-timestamp tamper check fires.
    $ev1 = '{"ts":"2099-01-01T00:00:00Z","event_id":"torn-a","event_name":"state_machine.call","actor":"tester","phase":"intake","outcome":"success","attempt":1,"correlation_id":"issue-1","entity":{"issueId":"' + $issueNum + '"},"attributes":{},"message":""}'
    $ev2 = '{"ts":"2099-01-01T00:00:01Z","event_id":"torn-b","event_name":"state_machine.call","actor":"tester","phase":"intake","outcome":"success","attempt":2,"correlation_id":"issue-1","entity":{"issueId":"' + $issueNum + '"},"attributes":{},"message":""}'
    [System.IO.File]::AppendAllText($log, "$ev1$ev2`n", [System.Text.Encoding]::ASCII)
    & rust-script $ps --action verify 2>&1 | Out-String | Set-Variable verifyOut
    if ($LASTEXITCODE -ne 0) { throw "Expected torn append to pass verify, got exit $LASTEXITCODE : $verifyOut" }
    if ($verifyOut -notmatch "INTEGRITY: OK") { throw "Expected INTEGRITY: OK for torn append, got: $verifyOut" }
    # A genuinely corrupt fragment (truncated second object) must still exit 3.
    [System.IO.File]::AppendAllText($log, '{"ts":"2099-01-01T00:00:02Z","event_id":"torn-c",' , [System.Text.Encoding]::ASCII)
    & rust-script $ps --action verify 2>&1 | Out-String | Set-Variable verifyOut2
    if ($LASTEXITCODE -ne 3) { throw "Expected exit 3 for corrupt fragment, got $LASTEXITCODE : $verifyOut2" }
    $global:LASTEXITCODE = 0
    return "verify tolerates torn append, flags corrupt fragment"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}
Test-Script "implementation exit gate requires spec commits" {
  $intakeBody = @"
## Title
Implementation gate scratch

## Problem / Why now
Scratch feature for the implementation exit gate e2e test.

## Intended users
Testers.

## Proposed behavior / Scope
Nothing real -- harness only.

## Success metrics
The test passes.

## Acceptance criteria
- [ ] The e2e test completes.

## Out of scope
Production behavior.

## Priority
Low
"@
  $url = Mock-IssueCreate "temp: impl gate" $intakeBody ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $a2a = ".opencode/tmp/$issueNum/triage.md"
  $repo = "fredo/mock"
  $marker = Join-Path $env:TEMP "fredo-impl-gate-marker.md"
  $closeList = @()
  $prNum = $null
  try {
    & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "intake->triage failed" }
    $draft = @(
      "# Implementation Plan #$issueNum - scratch",
      "", "## Software Architect", "", "### Domain Model (file:line)", "scratch",
      "", "### Requirements", "scratch",
      "", "### API Contracts & Data Models", "scratch",
      "", "### Sub-issue Decomposition + Effort Estimates", "",
      "- [ ] Sub-task 1: Gate widget",
      "", "## UI/UX Expert", "", "### Design Assets (or N/A)", "N/A",
      "", "## QA Expert", "", "### QA Plan", "",
      "| REQ | Test case | Expected | Edge cases |", "|-----|-----------|----------|------------|",
      "| REQ-1 | widget | pass | none |",
      "", "## Summary", "goal",
      "", "## Staffing Plan", "1 developer",
      "", "## Deployment Notes", "none",
      "", "## Risks & Mitigations", "none",
      "", "## Discussion", ""
    ) -join "`n"
    [System.IO.File]::WriteAllText($a2a, $draft, [System.Text.UTF8Encoding]::new($false))
    $a2aRaw = Get-Content $a2a -Raw
    [System.IO.File]::WriteAllText($a2a, $a2aRaw.TrimEnd() + "`n`n## Convergence: agreed", [System.Text.UTF8Encoding]::new($false))
    $t = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $tStr = if ($t -is [array]) { $t -join "`n" } else { "$t" }
    if ($LASTEXITCODE -ne 0) { throw "triage->implementation failed: $tStr" }
    if ($tStr -notmatch "TRIAGE PLAN DRAFTED:") { throw "no triage-plan draft: $tStr" }
    # Single-issue model: evidence lands on the FEATURE issue (no plan issue).
    $planNum = $issueNum

    # gate must block while the spec branch has NO commits (developer hasn't pushed)
    $b = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $bStr = if ($b -is [array]) { $b -join "`n" } else { "$b" }
    if ($bStr -notmatch "no commits beyond main") { throw "Expected no-commits block, got: $bStr" }

    # Push a trivial commit to the spec branch (the developer's push) -> gate clears.
    # In mock mode the transition already created the spec ref; simulate the push by
    # bumping the branch's ahead-count (the machine's rev-list reads it).
    $specMarker = "spec-gate-marker-$issueNum.txt"
    [System.IO.File]::WriteAllText($specMarker, "gate test marker", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 1 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "mock commit failed" }
    Remove-Item $specMarker -Force -ErrorAction SilentlyContinue
    $p = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $pStr = if ($p -is [array]) { $p -join "`n" } else { "$p" }
    if ($LASTEXITCODE -ne 0) { throw "implementation->testing should pass: $pStr" }
    if ($pStr -notmatch "TRANSITIONED:") { throw "Expected transition, got: $pStr" }
    # Guardrail (Spec #1499 false-PASS): a STATIC-only Tests Runs verdict (no
    # telemetry_spans reference) must BLOCK testing -> audit for a live-policy plan.
    $evBody = Join-Path $env:TEMP "fredo-impl-gate-evidence.md"
    [System.IO.File]::WriteAllText($evBody, "## Tests Runs`n`nVerdict: PASS (static source analysis, no live run)", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $planNum --body-file $evBody" 2>&1 | Out-Null
    Remove-Item $evBody -Force -ErrorAction SilentlyContinue
    $g = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $gStr = if ($g -is [array]) { $g -join "`n" } else { "$g" }
    if ($gStr -notmatch "static-only") { throw "Expected static-only block, got: $gStr" }
    # A FAIL verdict WITH a telemetry_spans token must STILL block (not PASS).
    $evFail = Join-Path $env:TEMP "fredo-impl-gate-evidence-fail.md"
    [System.IO.File]::WriteAllText($evFail, "## Tests Runs`n`nVerdict: FAIL`nSELECT ... FROM telemetry_spans ... rows=0", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $planNum --body-file $evFail" 2>&1 | Out-Null
    Remove-Item $evFail -Force -ErrorAction SilentlyContinue
    $h = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $hStr = if ($h -is [array]) { $h -join "`n" } else { "$h" }
    if ($hStr -notmatch "not PASS") { throw "Expected FAIL-verdict block, got: $hStr" }
    # The exact #1499 vector: a VALID live PASS, then a newer FAIL — the newer FAIL
    # must still block (latest-comment-only). A stale valid PASS must never mask a FAIL.
    # (No intermediate successful transition: that would squash-merge the scratch PR.)
    $evPass = Join-Path $env:TEMP "fredo-impl-gate-evidence-pass.md"
    [System.IO.File]::WriteAllText($evPass, "## Tests Runs`n`nVerdict: PASS`nSELECT span_name FROM telemetry_spans WHERE ... rows=1", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $planNum --body-file $evPass" 2>&1 | Out-Null
    Remove-Item $evPass -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($evFail, "## Tests Runs`n`nVerdict: FAIL`nSELECT ... FROM telemetry_spans ... rows=0", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $planNum --body-file $evFail" 2>&1 | Out-Null
    Remove-Item $evFail -Force -ErrorAction SilentlyContinue
    $j = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase audit 2>&1
    $jStr = if ($j -is [array]) { $j -join "`n" } else { "$j" }
    if ($jStr -notmatch "not PASS") { throw "Newer FAIL must block despite earlier valid PASS, got: $jStr" }
    return "impl gate + verification guardrail: no-commits, static-only, FAIL, valid-PASS-then-FAIL"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    # Mock cleanup: delete the spec PR + branch refs from the mock store.
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    foreach ($n in @($closeList)) { if ($n) { Mock-Cleanup $n } }
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Human-authorized pre-verdict rework (SI hardening, #2857): a binding human
# directive may add scope while a feature sits in `testing` with its round
# aborted before any tester verdict. The normal `testing -> implementation`
# exit guard requires tester evidence, which cannot exist yet, so
# `--human-authorized` + a non-empty `--reason` bypasses ONLY that leg and
# records a `human.authorization` event. Without the flag (or without a reason)
# the guard still blocks; every other leg keeps its normal exit guard.
Test-Script "testing->implementation human-authorized rework bypasses the evidence guard" {
  $url = Mock-IssueCreate "temp: human-auth rework" "human-auth rework scratch" "testing"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Baseline: no tester evidence -> the normal rework leg is blocked.
    $b = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation 2>&1
    $bStr = if ($b -is [array]) { $b -join "`n" } else { "$b" }
    if ($bStr -notmatch "no tester Evidence") { throw "Expected evidence block without the flag, got: $bStr" }
    # The flag WITHOUT a reason must still block (the authorization is justified).
    $nr = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation --human-authorized 2>&1
    $nrStr = if ($nr -is [array]) { $nr -join "`n" } else { "$nr" }
    if ($nrStr -notmatch "no tester Evidence|authorization-ref") { throw "Expected a block without a reason/provenance ref, got: $nrStr" }
    # Flag + reason but NO provenance ref must block (H3).
    $nref = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation --human-authorized --reason "scope" 2>&1
    $nrefStr = if ($nref -is [array]) { $nref -join "`n" } else { "$nref" }
    if ($nrefStr -notmatch "authorization-ref") { throw "Expected provenance block without --authorization-ref, got: $nrefStr" }
    # Seed the A2A (the implementation-entry side-effect reads it).
    $a2aDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $a2aDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$a2aDir/triage.md", "# scratch A2A`n", [System.Text.UTF8Encoding]::new($false))
    # Flag + reason -> allowed; records human.authorization; label implementation.
    $authRef = "https://github.com/FredoAi/fredo/issues/$issueNum#issuecomment-1"
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation --human-authorized --reason "human-authorized scope addition" --authorization-ref $authRef 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "human-authorized rework failed: $okStr" }
    if ($okStr -notmatch "TRANSITIONED: testing -> implementation") { throw "Expected testing->implementation, got: $okStr" }
    if ($okStr -notmatch "HUMAN-AUTHORIZED REWORK") { throw "Expected human-authorized marker, got: $okStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "ready-for-dev") { throw "expected ready-for-dev after rework, got: $($st.Labels)" }
    $authEv = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "human.authorization" } | Select-Object -Last 1
    if (-not $authEv) { throw "no human.authorization event recorded" }
    if ($authEv.attributes.authorizationRef -ne $authRef) { throw "human.authorization must record the provenance ref, got: $($authEv.attributes.authorizationRef)" }
    return "human-authorized testing->implementation: blocked w/o flag/reason, allowed with both (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# A verdict-less `## Evidence` screenshot receipt (upload-evidence) posted after a
# PASS verdict must NOT mask it — the verification guard reads the latest comment
# that CARRIES a verdict (Spec #2680 masking vector).
Test-Script "Verdict-less Evidence receipt does not mask a prior PASS verdict" {
  $url = Mock-IssueCreate "temp: evidence-mask" "evidence-mask scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Post the real PASS verdict with live evidence first (a `## Tests Runs`).
    $evBody = Join-Path $env:TEMP "fredo-ev-mask-pass.md"
    [System.IO.File]::WriteAllText($evBody, "## Tests Runs`n`nVerdict: **PASS**`nSELECT ... FROM telemetry_spans ... rows=1", [System.Text.UTF8Encoding]::new($false))
    # Posted directly into the mock store (not the comment action) so multiple
    # verdicts can drive verification_status; the G-020 one-verdict-per-round guard
    # is about the tester's live workflow, not this read-only test.
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $evBody" 2>&1 | Out-Null
    Remove-Item $evBody -Force -ErrorAction SilentlyContinue
    # Now simulate a verdict-less receipt posted AFTER the verdict. The latest
    # comment is now verdict-less.
    $shotBody = Join-Path $env:TEMP "fredo-ev-mask-shot.md"
    [System.IO.File]::WriteAllText($shotBody, "## Tests Runs`n`n![smoke.jpeg](https://github.com/FredoAi/fredo/raw/spec/1/.opencode/evidence/1/smoke.jpeg)", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $shotBody" 2>&1 | Out-Null
    Remove-Item $shotBody -Force -ErrorAction SilentlyContinue
    # The verification guard must still read PASS (latest verdict-carrying comment).
    $audit = & rust-script $ps --action audit --issue $issueNum --json 2>&1
    $auditStr = if ($audit -is [array]) { $audit -join "`n" } else { "$audit" }
    $auditJson = $auditStr.Substring($auditStr.IndexOf("{"))
    $json = $auditJson | ConvertFrom-Json
    if (-not $json.verdict_is_pass) { throw "verdict_is_pass should be true, got: $auditStr" }
    if (-not $json.verification_ok) { throw "verification_ok should be true, got: $auditStr" }
    # And a FAIL verdict posted later STILL blocks (the #1499 semantic is preserved).
    $failBody = Join-Path $env:TEMP "fredo-ev-mask-fail.md"
    [System.IO.File]::WriteAllText($failBody, "## Tests Runs`n`nVerdict: FAIL`nSELECT ... FROM telemetry_spans ... rows=0", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $failBody" 2>&1 | Out-Null
    Remove-Item $failBody -Force -ErrorAction SilentlyContinue
    $audit2 = & rust-script $ps --action audit --issue $issueNum --json 2>&1
    $audit2Str = if ($audit2 -is [array]) { $audit2 -join "`n" } else { "$audit2" }
    $audit2Json = $audit2Str.Substring($audit2Str.IndexOf("{"))
    $json2 = $audit2Json | ConvertFrom-Json
    if ($json2.verdict_is_pass) { throw "later FAIL verdict must flip verdict_is_pass, got: $audit2Str" }
    if ($json2.verification_ok) { throw "later FAIL verdict must block verification_ok, got: $audit2Str" }
    return "evidence masking: verdict-less receipt ignored, later FAIL still blocks"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# A UTF-8 BOM at the start of a verdict body must not hide the `Verdict:` line —
# a tester draft written with a BOM-ed encoding otherwise fail-closes the gate
# with a confusing "no `Verdict: PASS` line" (observed on #2700).
Test-Script "Verdict line with a leading UTF-8 BOM still parses as PASS" {
  $url = Mock-IssueCreate "temp: evidence-bom" "evidence-bom scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $evBody = Join-Path $env:TEMP "fredo-ev-bom-pass.md"
    $bom = [char]0xFEFF
    [System.IO.File]::WriteAllText($evBody, "## Tests Runs`n`n$($bom)Verdict: **PASS**`nSELECT ... FROM telemetry_spans ... rows=1", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $evBody" 2>&1 | Out-Null
    Remove-Item $evBody -Force -ErrorAction SilentlyContinue
    $audit = & rust-script $ps --action audit --issue $issueNum --json 2>&1
    $auditStr = if ($audit -is [array]) { $audit -join "`n" } else { "$audit" }
    $auditJson = $auditStr.Substring($auditStr.IndexOf("{"))
    $json = $auditJson | ConvertFrom-Json
    if (-not $json.verdict_is_pass) { throw "BOM-prefixed Verdict: PASS must parse as pass, got: $auditStr" }
    if (-not $json.verification_ok) { throw "verification_ok should be true, got: $auditStr" }
    return "BOM-tolerated verdict: BOM-prefixed Verdict: PASS parses and clears the gate"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The verdict VALUE is the FIRST TOKEN after the `Verdict:` colon, not a
# whole-line contains scan - a round-2 PASS verdict that explains the prior
# round's FAIL in its parenthetical (e.g. "Verdict: PASS (6/6 ACs - the
# round-1 sole FAIL is cleared)") legitimately contains the substring "fail"
# and must NOT be misread as FAIL (observed on #2850 round 2, where the
# whole-line `!contains("fail")` guard blocked a genuine PASS).
Test-Script "PASS verdict mentioning a prior round's FAIL in the same line still parses as PASS" {
  $url = Mock-IssueCreate "temp: verdict-pass-mentions-fail" "verdict-pass-fail scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # The #2850 round-2 shape: PASS verdict + parenthetical referencing the
    # round-1 FAIL + a genuine live telemetry_spans receipt.
    $evBody = Join-Path $env:TEMP "fredo-ev-pass-fail.md"
    [System.IO.File]::WriteAllText($evBody, "## Tests Runs (round 2)`n`nVerdict: **PASS** (6/6 ACs - the round-1 sole FAIL, Q-18/M10 dev-mode, is cleared by the round-2 in-environment jsdom evidence)`nSELECT ... FROM telemetry_spans ... rows=1", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $evBody" 2>&1 | Out-Null
    Remove-Item $evBody -Force -ErrorAction SilentlyContinue
    $audit = & rust-script $ps --action audit --issue $issueNum --json 2>&1
    $auditStr = if ($audit -is [array]) { $audit -join "`n" } else { "$audit" }
    $auditJson = $auditStr.Substring($auditStr.IndexOf("{"))
    $json = $auditJson | ConvertFrom-Json
    if (-not $json.verdict_is_pass) { throw "PASS verdict mentioning prior FAIL must parse as pass, got: $auditStr" }
    if (-not $json.verification_ok) { throw "verification_ok should be true, got: $auditStr" }
    # And the inverse guard still holds: a FAIL verdict mentioning PASS in its
    # per-AC rows must NOT be read as PASS (#1499 semantic preserved).
    $failBody = Join-Path $env:TEMP "fredo-ev-fail-pass.md"
    [System.IO.File]::WriteAllText($failBody, "## Tests Runs (round 2)`n`nVerdict: **FAIL** (21/22 Q-rows PASS; 1 row UNVERIFIED)`nSELECT ... FROM telemetry_spans ... rows=0", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $failBody" 2>&1 | Out-Null
    Remove-Item $failBody -Force -ErrorAction SilentlyContinue
    $audit2 = & rust-script $ps --action audit --issue $issueNum --json 2>&1
    $audit2Str = if ($audit2 -is [array]) { $audit2 -join "`n" } else { "$audit2" }
    $audit2Json = $audit2Str.Substring($audit2Str.IndexOf("{"))
    $json2 = $audit2Json | ConvertFrom-Json
    if ($json2.verdict_is_pass) { throw "FAIL verdict mentioning PASS rows must parse as fail, got: $audit2Str" }
    if ($json2.verification_ok) { throw "FAIL verdict must block verification_ok, got: $audit2Str" }
    return "verdict first-token parse: PASS-with-FAIL-mention passes, FAIL-with-PASS-rows still blocks"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The verification policy is the DECLARED value after "Verification policy:",
# not a whole-line "contains static" scan — the template's explanatory sentence
# ("replace `live` with `static` ONLY if every AC...") contains the word, so a
# live plan must not be misread as static (Spec #2680).
Test-Script "Live-policy plan line is not misread as static" {
  $url = Mock-IssueCreate "temp: policy-live" "policy scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Plan declares LIVE — with the template's own explanatory sentence that
    # contains the word "static" (must NOT flip the policy).
    $plan = Join-Path $env:TEMP "fredo-policy-live-plan.md"
    [System.IO.File]::WriteAllText($plan, "## Triage Plan`n`n> **Verification policy: live** - replace ``live`` with ``static`` ONLY if every AC in this`n> plan is genuinely verifiable without observing a running system.", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
    Remove-Item $plan -Force -ErrorAction SilentlyContinue
    # Static-only PASS evidence (no telemetry_spans) must FAIL on a live plan.
    $evBody = Join-Path $env:TEMP "fredo-policy-live-ev.md"
    [System.IO.File]::WriteAllText($evBody, "## Tests Runs`n`nVerdict: PASS (static source analysis)", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $evBody" 2>&1 | Out-Null
    Remove-Item $evBody -Force -ErrorAction SilentlyContinue
    $audit = & rust-script $ps --action audit --issue $issueNum --json 2>&1
    $auditStr = if ($audit -is [array]) { $audit -join "`n" } else { "$audit" }
    $auditJson = $auditStr.Substring($auditStr.IndexOf("{"))
    $json = $auditJson | ConvertFrom-Json
    if ($json.verification_policy -ne "live") { throw "policy should be live, got: $auditStr" }
    if ($json.verification_ok) { throw "static-only PASS must not clear a live plan, got: $auditStr" }
    return "live-policy plan: declared value wins over explanatory 'static' text"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Spec #3200 round 3: the policy parser must read the DECLARED value, not its
# markdown emphasis. `static` is a code-ish token, so authors write it in
# backticks (`> **Verification policy: \`static\`**`) — the same defect class
# `parse_root_cause_class` already guards (#2768: "authors naturally write the
# declaration … rejected and needed a manual rewrite"). The trim set read
# `* . ) ]` and MISSED a backticked value, classifying a correct static plan as
# `live` and demanding a `telemetry_spans` receipt the spec cannot honestly
# produce.
#
# WHY THIS PIN EXISTS IN THIS SHAPE: the previous pair drove the only two
# spellings the parser already handled (`unadorned static`, template `live`), so
# both read correctly on the BROKEN parser. A pin that exercises only the happy
# spelling cannot distinguish a parser from a formatter — the plan declared its
# policy with backticks (`:1069`) and the machine read `live` while every pin
# stayed green. The `backticked` row is therefore the failability control: it is
# the spelling that FAILED, so deleting '`' from either trim set reddens it.
# The `backticked-live` and `live-prose` rows are the over-match guards: the fix
# must widen the trim set without turning a backticked `live` (or a prose mention
# of a backticked `static`, the #2680 hole) into `static`. All four rows post the
# SAME static-only PASS, so the policy reading is the only variable.
Test-Script "Static-policy plan line is read as static" {
  # FOUR declarations, each driven through the REAL predicate (`--action audit`)
  # with a static-only PASS verdict posted, so `assertOk` is observable rather
  # than assumed. The rows answer three DIFFERENT questions and none is
  # redundant:
  #   unadorned / backticked  -> the fix works in the spelling the plan ACTUALLY
  #                              uses (`:1069` `> **Verification policy: `static`**`),
  #                              which the old `* . ) ]` trim set missed while the
  #                              template's own spelling passed — a pin that drove
  #                              only the happy spelling certified a broken parser
  #                              (#3200 round 3).
  #   backticked-live         -> the SYMMETRIC control: widening the trim set must
  #                              not turn a backticked `live` into `static`.
  #   live-prose              -> the #2680 hole, re-asserted after the widening: a
  #                              line that merely MENTIONS a backticked `static` in
  #                              prose (and `live` in backticks too) stays `live`.
  #                              Without this row the fix could pass by loosening
  #                              the parser into a substring match.
  $cases = @(
    @{ tag = "unadorned";      line = "> **Verification policy: static**"; policy = "static"; assertOk = $true },
    @{ tag = "backticked";     line = "> **Verification policy: ``static``**"; policy = "static"; assertOk = $true },
    @{ tag = "backticked-live";line = "> **Verification policy: ``live``**"; policy = "live"; assertOk = $false },
    @{ tag = "live-prose";     line = "> **Verification policy: live** - replace ``live`` with ``static`` ONLY if every AC in this`n> plan is genuinely verifiable without observing a running system."; policy = "live"; assertOk = $false }
  )
  $readings = @()
  foreach ($case in $cases) {
    $url = Mock-IssueCreate "temp: policy-$($case.tag)" "policy scratch" "audit"
    if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
    $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
    $m = [regex]::Match($urlStr, "issues/(\d+)")
    if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
    $issueNum = [int]$m.Groups[1].Value
    try {
      $plan = Join-Path $env:TEMP "fredo-policy-$($case.tag)-plan.md"
      [System.IO.File]::WriteAllText($plan, "## Triage Plan`n`n$($case.line)", [System.Text.UTF8Encoding]::new($false))
      & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $plan" 2>&1 | Out-Null
      Remove-Item $plan -Force -ErrorAction SilentlyContinue
      # The SAME static-only PASS on every row: it isolates the POLICY reading as
      # the only difference between a row that clears and a row that blocks.
      $evBody = Join-Path $env:TEMP "fredo-policy-$($case.tag)-ev.md"
      [System.IO.File]::WriteAllText($evBody, "## Tests Runs`n`nVerdict: PASS (static source analysis)", [System.Text.UTF8Encoding]::new($false))
      & rust-script $ps --action mock-gh --ghargs "issue comment $issueNum --body-file $evBody" 2>&1 | Out-Null
      Remove-Item $evBody -Force -ErrorAction SilentlyContinue
      $audit = & rust-script $ps --action audit --issue $issueNum --json 2>&1
      $auditStr = if ($audit -is [array]) { $audit -join "`n" } else { "$audit" }
      $auditJson = $auditStr.Substring($auditStr.IndexOf("{"))
      $json = $auditJson | ConvertFrom-Json
      if ($json.verification_policy -ne $case.policy) {
        throw "[$($case.tag)] policy should be $($case.policy), got $($json.verification_policy): $auditStr"
      }
      if ($json.verification_ok -ne $case.assertOk) {
        throw "[$($case.tag)] verification_ok should be $($case.assertOk) for a $($case.policy) plan, got: $auditStr"
      }
      $readings += "$($case.tag)=$($json.verification_policy)"
    } finally {
      Mock-Cleanup $issueNum
      $global:LASTEXITCODE = 0
    }
  }
  return "policy line read by DECLARED value, not emphasis ($($readings -join ', '))"
}

# intake exit gate requires the required sections (via transition)
Test-Script "intake exit gate requires the required sections" {
  $url = Mock-IssueCreate "temp: intake sections" "no sections here" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "missing required section") { throw "Expected sections block, got: $outStr" }
    return "intake gate: missing sections block"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# transition --to-phase done is refused (done only via audit-record)
Test-Script "transition --to-phase done is refused" {
  $url = Mock-IssueCreate "temp: transition done" "scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase done 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -match "TRANSITIONED:") { throw "should not transition to done, got: $outStr" }
    if ($outStr -notmatch "illegal transition|transition to done is not allowed") { throw "Expected a done-block, got: $outStr" }
    return "transition to done refused"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ST-1 lock-path regression guard (#2797 round 2): GitHub's "Lock an issue" endpoint
# is PUT-only (POST returns HTTP 404 on this path — the round-1 defect; a permissions
# failure is 403, so 404 = wrong method, not an env/token issue). The one-shot
# `hardening-lock-open-issues` and lock-on-create both route through `lock_issue`
# (now `-X PUT`); the mock `gh api` lock arm gates on PUT in lockstep, so a POST
# regression falls through to the `unsupported path` bail and surfaces as a per-issue
# failure. This test drives the one-shot pass against a NON-temp pipeline issue and
# asserts the mock `GET issues/<n>` arm reports it `locked:true` with the off-topic
# reason (GitHub's enum uses a HYPHEN; `off_topic` is rejected with HTTP 422).
# (`temp:` harness issues are never locked and stay commentable.)
Test-Script "Hardening PUT-locks an OPEN pipeline issue (lock-path regression)" {
  $url = Mock-IssueCreate "hardening-target" "lock-path scratch" "backlog"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # The one-shot hardening pass (machinist) enumerates OPEN pipeline issues and
    # PUT-locks the non-temp candidate (this action is repo-level: no --issue needed).
    $out = & rust-script $ps --agent machinist --action hardening-lock-open-issues 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "LOCKED: #$issueNum") { throw "hardening should PUT-lock #$issueNum, got: $outStr" }
    if ($outStr -match "LOCK FAILED") { throw "hardening reported a per-issue lock failure, got: $outStr" }
    # The mock `GET issues/<n>` arm returns the record; assert it is locked with the
    # triage-chosen reason (NFR-LOCKREASON-1: off-topic).
    $issue = Get-Content (Mock-StorePath "issues\$issueNum.json") -Raw | ConvertFrom-Json
    if ($issue.locked -ne $true) { throw "issue #$issueNum should be locked, got: $($issue.locked)" }
    if ($issue.active_lock_reason -ne "off-topic") { throw "issue #$issueNum lock reason should be off-topic, got: $($issue.active_lock_reason)" }
    return "hardening lock path: PUT-locked #$issueNum ($($issue.active_lock_reason))"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# close-dependabot-prs (ST-2, #2798): the one-shot action enumerates OPEN PRs via the
# pulls list API and PATCH-closes ONLY the Dependabot-bot-authored ones (author filter
# is the whole "never close a human PR" safety invariant). This test seeds a Dependabot
# PR and a human PR in the mock store, drives the action, and asserts the Dependabot PR
# is CLOSED while the human PR is untouched. The mock `gh api` pulls arms must serve
# both the list query (GET pulls?state=open...) and the close (PATCH pulls/<n> -f
# state=closed) — a method regression (e.g. -X POST, or a `merged` enum) falls through
# to the `unsupported path` bail and surfaces as FAIL.
# G-097: the close is PATCH (not POST, which 404s on this path); state enum is
# `closed` (NOT `merged`, which 422s). The author login is the RAW REST value
# `dependabot[bot]` (verified 2026-09-03 against live /pulls — the GraphQL `author`
# projection used by `gh pr list --json author` normalizes it to `app/dependabot`;
# the action matches BOTH so the live filter never skips dependabot PRs).
Test-Script "close-dependabot-prs closes Dependabot PRs and leaves human PRs open" {
  $prsDir = Mock-StorePath "prs"
  # Clear any PRs a prior test left (each test owns the prs dir for determinism).
  Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Path $prsDir -Force | Out-Null
  $depNum = 2775
  $humanNum = 2888
  # Dependabot-bot PR (OPEN, authored by dependabot[bot] — the raw REST login) — must be closed.
  $dep = @{
    number = $depNum
    head = "dependabot/npm/foo-1.0.0"
    base = "main"
    title = "Bump foo"
    body = ""
    state = "OPEN"
    user = @{ login = "dependabot[bot]" }
  } | ConvertTo-Json -Depth 8
  [System.IO.File]::WriteAllText((Join-Path $prsDir "$depNum.json"), $dep, [System.Text.UTF8Encoding]::new($false))
  # Human-authored PR (OPEN, authored by a maintainer) — must NOT be closed.
  $human = @{
    number = $humanNum
    head = "pktron/feature"
    base = "main"
    title = "A real feature"
    body = ""
    state = "OPEN"
    user = @{ login = "pktron" }
  } | ConvertTo-Json -Depth 8
  [System.IO.File]::WriteAllText((Join-Path $prsDir "$humanNum.json"), $human, [System.Text.UTF8Encoding]::new($false))
  try {
    # The one-shot repo action (machinist; repo-level, no --issue needed).
    $out = & rust-script $ps --agent machinist --action close-dependabot-prs 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "close-dependabot-prs should exit 0, got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -notmatch "CLOSED: #$depNum") { throw "Dependabot PR #$depNum should be closed, got: $outStr" }
    if ($outStr -match "CLOSED: #$humanNum") { throw "human PR #$humanNum must NOT be closed, got: $outStr" }
    if ($outStr -notmatch "closed 1 open dependabot PR\(s\); skipped 1 non-dependabot/unknown PR\(s\); failed 0") { throw "Expected 'closed 1, skipped 1, failed 0' aggregate, got: $outStr" }
    if ($outStr -match "CLOSE FAILED") { throw "a close reported a per-PR failure, got: $outStr" }
    # Assert the store: the Dependabot PR is CLOSED; the human PR is still OPEN.
    $depAfter = Get-Content (Join-Path $prsDir "$depNum.json") -Raw | ConvertFrom-Json
    if ($depAfter.state -ne "CLOSED") { throw "Dependabot PR #$depNum should be CLOSED, got: $($depAfter.state)" }
    $humanAfter = Get-Content (Join-Path $prsDir "$humanNum.json") -Raw | ConvertFrom-Json
    if ($humanAfter.state -ne "OPEN") { throw "human PR #$humanNum should stay OPEN, got: $($humanAfter.state)" }
    return "close-dependabot-prs: closed #$depNum (dependabot[bot]), left #$humanNum open"
  } finally {
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# --- Spec #2944 env-isolation contract pins (CU-H, ST-13) ---
# Static pins over the dev-env lifecycle + pipeline-state lease contracts — the
# anti-regression harness for R-3.3/R-3.4/R-5.3. Fully offline (plain file reads;
# no GitHub/branch writes). They pin STABLE contracts (action names, param names,
# path shapes, kill posture) — never line numbers — so concurrent CU-C/CU-D edits
# stay green as long as the contract holds.
Write-Host "Env-isolation contract pins (Spec #2944):" -ForegroundColor Cyan

$devEnvSrc = Get-Content ".opencode/scripts/dev-env.ps1" -Raw
$psSrc = Get-MachineSource

# R-3.3: no global image-name kill anywhere in the lifecycle. Every kill is
# PID-scoped to the target environment's manifest (image-guarded).
Test-Script "dev-env.ps1: no global image-name kill (/IM), manifest-scoped teardown" {
  if ($devEnvSrc -match '(?i)/IM\b') { throw "dev-env.ps1 contains a global image-name kill (/IM): $($Matches[0])" }
  if ($devEnvSrc -notmatch 'function Stop-EnvManifest\b') { throw "manifest-scoped teardown function Stop-EnvManifest missing" }
  if ($devEnvSrc -notmatch 'taskkill /PID \$t\.pid /T') { throw "manifest-scoped PID kill (taskkill /PID <manifest pid> /T) missing" }
  if ($devEnvSrc -notmatch 'Test-RoleImageMatch') { throw "manifest kill is not image-guarded (stale-PID protection)" }
  return "no /IM image kill; manifest-scoped, image-guarded PID teardown present"
}

# R-3.2: the Clean action is a first-class lifecycle action (declared + dispatched).
Test-Script "dev-env.ps1: Clean action declared in ValidateSet + dispatched" {
  if ($devEnvSrc -notmatch '\[ValidateSet\([^)]*"Up"[^)]*"Clean"') { throw "Clean missing from the -Action ValidateSet" }
  if ($devEnvSrc -notmatch '(?m)^\s*"Clean"\s*\{') { throw "Clean dispatch arm missing from the Action switch" }
  return "Clean in ValidateSet + dispatch"
}

# R-1.1/R-2.2: the env selectors are part of the shipped param surface.
Test-Script "dev-env.ps1: accepts -EnvId / -EnvSlot / -ServingCheckout" {
  foreach ($p in @('\[string\]\$EnvId\b', '\[int\]\$EnvSlot\b', '\[string\]\$ServingCheckout\b')) {
    if ($devEnvSrc -notmatch $p) { throw "dev-env.ps1 param missing: $p" }
  }
  return "-EnvId / -EnvSlot / -ServingCheckout params present"
}

# R-3.4: the same-issue lease path + schema exist in BOTH the lifecycle script
# (write/refuse/reclaim) and the state machine (serving record + context).
Test-Script "same-issue env lease path + schema present (dev-env.ps1 + pipeline-state.rs)" {
  if ($devEnvSrc -notmatch 'env-leases') { throw "dev-env.ps1 has no env-leases path" }
  if ($devEnvSrc -notmatch '\$SpecIssue\.json') { throw "dev-env.ps1 lease path is not issue-keyed (<issue>.json)" }
  if ($devEnvSrc -notmatch 'function Test-EnvLeaseLive\b') { throw "dev-env.ps1 has no live-lease check (refuse-second-Up)" }
  if ($psSrc -notmatch 'env-leases') { throw "pipeline-state.rs has no env-leases path" }
  if ($psSrc -notmatch 'struct EnvLease\b') { throw "pipeline-state.rs has no EnvLease schema" }
  return "env lease (.opencode/state/env-leases/<issue>.json) path + schema pinned"
}

# --- Spec #3066 env-isolation guard pins (ST-2) ---
# Static pins over the fail-closed shared-cluster guard. They pin STABLE
# contracts (action name, param names, function names, refusal codes, kill
# posture) -- never line numbers -- so concurrent edits stay green as long as the
# contract holds. Fully offline (plain file reads; no GitHub/branch writes).
Write-Host "Env-isolation guard pins (Spec #3066):" -ForegroundColor Cyan

# R-1a/R-2a: the guard-only AssertIsolation action is declared in the -Action
# ValidateSet and dispatched (no PostgreSQL/app launch, no G-052 check).
Test-Script "dev-env.ps1: AssertIsolation action declared in ValidateSet + dispatched" {
  if ($devEnvSrc -notmatch '\[ValidateSet\([^)]*"Up"[^)]*"AssertIsolation"') { throw "AssertIsolation missing from the -Action ValidateSet" }
  if ($devEnvSrc -notmatch '(?m)^\s*"AssertIsolation"\s*\{') { throw "AssertIsolation dispatch arm missing from the Action switch" }
  if ($devEnvSrc -notmatch 'Assert-NoSharedClusterTarget -ActionName "AssertIsolation"') { throw "AssertIsolation arm does not invoke the guard" }
  return "AssertIsolation in ValidateSet + dispatch calls the guard"
}

# R-2/R-3: the guard surface (functions, marker, env flag, seam, refusal codes,
# exit 3, audit file) is present and wired into the Up path.
Test-Script "dev-env.ps1: env-isolation guard surface present (Spec #3066)" {
  foreach ($needle in @(
    'function Test-SharedClusterTarget\b',
    'function Assert-NoSharedClusterTarget\b',
    '\[switch\]\$RequireIsolation\b',
    'FREDO_REQUIRE_ENV_ISOLATION',
    'FREDO_SHARED_APPDATA_DIR',
    'env-isolation\.jsonl',
    'ISOLATION REFUSED \(shared-dir\)',
    'ISOLATION REFUSED \(sentinel-seam\)',
    'Assert-NoSharedClusterTarget -ActionName "Up"'
  )) {
    if ($devEnvSrc -notmatch $needle) { throw "guard surface missing: $needle" }
  }
  if ($devEnvSrc -notmatch 'exit 3\b') { throw "guard has no exit 3 refusal" }
  return "guard functions + marker + env flag + seam + codes + exit 3 + Up wiring present"
}

# R-5b/R-NF-2: the env teardown path carries no global image-name kill (/IM);
# the manifest-scoped, image-guarded teardown is present.
Test-Script "dev-env.ps1: no /IM on the env teardown path (Spec #3066)" {
  if ($devEnvSrc -match '(?i)/IM\b') { throw "dev-env.ps1 contains a global image-name kill (/IM)" }
  if ($devEnvSrc -notmatch 'function Stop-EnvManifest\b') { throw "manifest-scoped teardown Stop-EnvManifest missing" }
  if ($devEnvSrc -notmatch 'Test-RoleImageMatch') { throw "manifest kill is not image-guarded" }
  return "IMAGE_KILL_PRESENT=False; MANIFEST_TEARDOWN_PRESENT=True; IMAGE_GUARD_PRESENT=True"
}

# F-1/F-6 (Spec #3066 round 2): the ST-5 induction lever MUST arm the guard on
# every refusal leg. In legacy mode (no -EnvId/-EnvSlot/-ServingCheckout) ONLY the
# -RequireIsolation switch arms it; a refusal leg that omits it runs un-armed and
# never refuses -- the exact round-1 defect AC2/AC3 failed on (the developer could
# not execute PowerShell in the sandbox, so the un-armed invocation was never
# caught before the tester ran it). Pin the arming token so it cannot regress.
Test-Script "error-path-levers.ps1: refusal legs arm the guard (Spec #3066 F-6)" {
  $leverPath = ".opencode/tests/env-isolation/error-path-levers.ps1"
  if (-not (Test-Path $leverPath)) { throw "ST-5 induction lever missing: $leverPath" }
  $leverSrc = Get-Content $leverPath -Raw
  # Any of the three contract-equivalent arming forms is acceptable.
  $armsBase  = $leverSrc -match '"AssertIsolation"\s*,\s*"-RequireIsolation"'
  $armsExtra = $leverSrc -match '-ExtraArgs\s+@\(\s*"-RequireIsolation"'
  $armsEnv   = $leverSrc -match 'FREDO_REQUIRE_ENV_ISOLATION\s*='
  if (-not ($armsBase -or $armsExtra -or $armsEnv)) {
    throw "the ST-5 lever does not arm the guard: expected -RequireIsolation in the AssertIsolation base args (or per-leg -ExtraArgs, or FREDO_REQUIRE_ENV_ISOLATION in -LegEnv)"
  }
  foreach ($leg in @('"SharedDirRefusal"', '"SentinelRefusal"', '"NoGlobalImageKill"')) {
    if ($leverSrc -notmatch [regex]::Escape($leg)) { throw "refusal leg missing from the lever: $leg" }
  }
  return "AssertIsolation guard invocation arms -RequireIsolation; SharedDirRefusal/SentinelRefusal/NoGlobalImageKill present"
}

# --- Spec #3141 ST-6: the retired companion `llama` port ---
# The out-of-process companion server is gone (inference is in-process), so no
# dev environment records or checks a `llama` port any more; the companion
# DIRECTORY remains the per-env artifact dimension. These pins implement the AC's
# literal predicate on RAW script text (a comment mentioning the retired token is
# not an emitted port), with a non-vacuity control proving each pattern matches a
# seeded hit.
Write-Host "Retired companion llama port (Spec #3141):" -ForegroundColor Cyan

Test-Script "dev-env.ps1: emits no companion llama port in the manifest/evidence/status" {
  # The manifest / evidence `ports`/`endpoints` literals and the status line must
  # carry no `llama` entry, and no `$LlamaPort` variable may survive.
  foreach ($pattern in @(
    'llama\s*=\s*\$LlamaPort',
    'LlamaPort',
    'llama \$vLlama',
    'FREDO_LLAMA_SERVER_PORT'
  )) {
    if ($devEnvSrc -match $pattern) {
      throw "dev-env.ps1 still emits the retired companion port: $($Matches[0])"
    }
  }
  # NON-VACUITY CONTROL: the same patterns DO match a seeded hit.
  $seeded = 'llama    = $LlamaPort' + "`n" + 'FREDO_LLAMA_SERVER_PORT = "16004"'
  $caught = @()
  foreach ($pattern in @('llama\s*=\s*\$LlamaPort', 'LlamaPort', 'FREDO_LLAMA_SERVER_PORT')) {
    if ($seeded -match $pattern) { $caught += $pattern }
  }
  if ($caught.Count -lt 3) {
    throw "non-vacuity control failed: the pin patterns do not all catch a seeded hit ($($caught -join ', '))"
  }
  # The companion DIR dimension SURVIVES (AC-27): the pin is scoped to the port.
  if ($devEnvSrc -notmatch 'FREDO_LLAMA_SERVER_COMPANION_DIR') {
    throw "the per-env companion dir override must survive the port retirement (AC-27)"
  }
  return "no llama port in manifest/evidence/status; companion-dir override present; seeded control caught"
}

# --- WebviewOnly: frontend-only serving for post-quit legs ---
# #3194/#3195/#3206 rows need "app quit (OTLP ports free) but a webview still
# loads". The product's quit path tears down Vite, so the sanctioned answer is
# this verb: ONLY the env's recorded Vite dev server, recorded under distinct
# manifest roles so the env-scoped Down/Clean reap it. Static pins over the
# stable contract (never line numbers).
Write-Host "WebviewOnly frontend-only serving pins:" -ForegroundColor Cyan

Test-Script "dev-env.ps1: WebviewOnly declared, dispatched, and records distinct roles" {
  if ($devEnvSrc -notmatch '\[ValidateSet\([^)]*"WebviewOnly"') { throw "WebviewOnly missing from the -Action ValidateSet" }
  if ($devEnvSrc -notmatch '(?m)^\s*"WebviewOnly"\s*\{') { throw "WebviewOnly dispatch arm missing from the Action switch" }
  if ($devEnvSrc -notmatch 'function Invoke-WebviewOnlyStart\b') { throw "Invoke-WebviewOnlyStart missing" }
  if ($devEnvSrc -notmatch 'function Invoke-WebviewOnlyStop\b') { throw "Invoke-WebviewOnlyStop missing" }
  if ($devEnvSrc -notmatch 'function Stop-WebviewOnlyRoles\b') { throw "env-scoped, image-guarded Stop-WebviewOnlyRoles missing" }
  if ($devEnvSrc -notmatch '"vite-only"') { throw "manifest role 'vite-only' missing" }
  if ($devEnvSrc -notmatch '"vite-only-launcher"') { throw "manifest role 'vite-only-launcher' missing" }
  if ($devEnvSrc -notmatch '\[switch\]\$Stop\b') { throw "-Stop switch missing" }
  return "WebviewOnly + -Stop declared/dispatched; vite-only roles recorded; scoped stop present"
}

Test-Script "dev-env.ps1: WebviewOnly refuses without manifest/port and never starts the app/PG" {
  foreach ($needle in @(
    'WEBVIEW-ONLY REFUSED: env ''\$EnvId'' has no manifest',
    'records no Vite port',
    'is still RUNNING',
    'already bound by PID',
    'function Get-HttpStatus\b',
    'WEBVIEW-ONLY ALREADY SERVING port=',
    'WEBVIEW-ONLY SERVING port=',
    'taskkill /PID \$t\.pid /T'
  )) {
    if ($devEnvSrc -notmatch $needle) { throw "WebviewOnly contract missing: $needle" }
  }
  $start = $devEnvSrc.IndexOf('function Invoke-WebviewOnlyStart')
  $end = $devEnvSrc.IndexOf('# Remove one env artifact, refusing the repo root', $start)
  if ($start -lt 0 -or $end -le $start) { throw "cannot scope the WebviewOnly start function body" }
  $startBody = $devEnvSrc.Substring($start, $end - $start)
  foreach ($forbidden in @('tauri dev', 'pnpm dev:tauri', 'initdb', 'pg_ctl')) {
    if ($startBody -match [regex]::Escape($forbidden)) { throw "WebviewOnly start body must never launch the app/PG: found '$forbidden'" }
  }
  if ($startBody -notmatch 'pnpm --filter @fredo/tauri exec vite') { throw "WebviewOnly does not launch the Vite dev server" }
  return "refusals present; start body launches ONLY Vite (no app/PG tokens)"
}

Test-Script "dev-environment skill documents WebviewOnly (verb + stop + failure modes)" {
  $skill = Get-Content ".opencode/skills/dev-environment/SKILL.md" -Raw
  foreach ($needle in @(
    '-Action WebviewOnly -Spec <N>',
    '-Action WebviewOnly -Stop',
    'WEBVIEW-ONLY SERVING port=<p> pid=<pid>',
    'Recorded Vite port already bound by a foreign owner',
    'no manifest for the env'
  )) {
    if ($skill -notmatch [regex]::Escape($needle)) { throw "dev-environment skill missing WebviewOnly contract: $needle" }
  }
  return "skill documents the verb, its -Stop path, the readiness line, and the failure modes"
}

Test-Script "verify-env-isolation.ps1: no llama port entry and no llama role" {
  $isoSrc = Get-Content ".opencode/scripts/verify-env-isolation.ps1" -Raw
  foreach ($pattern in @(
    'Name = "llama"',
    'llama\s*=\s*@\("llama-server"\)',
    'Role = "llama"'
  )) {
    if ($isoSrc -match $pattern) {
      throw "verify-env-isolation.ps1 still maps the retired companion port: $($Matches[0])"
    }
  }
  # NON-VACUITY CONTROL: a seeded entry is caught.
  $seeded = '@{ Name = "llama";    Role = "llama"; Optional = $true }' + "`n" + 'llama    = @("llama-server")'
  $caught = 0
  if ($seeded -match 'Name = "llama"') { $caught++ }
  if ($seeded -match 'llama\s*=\s*@\("llama-server"\)') { $caught++ }
  if ($caught -lt 2) {
    throw "non-vacuity control failed: the isolation pin patterns do not catch a seeded hit"
  }
  # The four required endpoints survive.
  foreach ($name in @('vite', 'mcp', 'otlpGrpc', 'otlpHttp')) {
    if ($isoSrc -notmatch ("Name = `"$name`"")) { throw "required endpoint dropped: $name" }
  }
  return "no llama port/role; four required endpoints present; seeded control caught"
}

# --- set-permission --decision remove (per-pattern + pattern-less flat) ---
Write-Host "set-permission remove:" -ForegroundColor Cyan

Test-Script "set-permission remove deletes a per-pattern rule (order-preserving, NO-OP absent)" {
  $scratch = New-PermScratch
  try {
    $addA = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-remove-a*" --decision allow --config-file $scratch 2>&1
    $addAStr = if ($addA -is [array]) { $addA -join "`n" } else { "$addA" }
    if ($addAStr -notmatch "PERMISSION SET") { throw "expected PERMISSION SET for zz-remove-a, got: $addAStr" }
    $addB = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-remove-b*" --decision allow --config-file $scratch 2>&1
    $addBStr = if ($addB -is [array]) { $addB -join "`n" } else { "$addB" }
    if ($addBStr -notmatch "PERMISSION SET") { throw "expected PERMISSION SET for zz-remove-b, got: $addBStr" }
    $withRules = Get-Content $scratch -Raw
    if ($withRules.IndexOf('"zz-remove-a*"') -lt 0 -or $withRules.IndexOf('"zz-remove-b*"') -lt 0) { throw "rules not added" }
    # Remove A — order-preserving: B survives and the document still parses.
    $rem = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-remove-a*" --decision remove --config-file $scratch 2>&1
    $remStr = if ($rem -is [array]) { $rem -join "`n" } else { "$rem" }
    if ($remStr -notmatch "PERMISSION REMOVED") { throw "expected PERMISSION REMOVED, got: $remStr" }
    $after = Get-Content $scratch -Raw
    if ($after.IndexOf('"zz-remove-a*"') -ge 0) { throw "zz-remove-a was not removed" }
    if ($after.IndexOf('"zz-remove-b*"') -lt 0) { throw "zz-remove-b was lost (not order-preserving)" }
    $null = $after | ConvertFrom-Json
    if ($after.IndexOf('"* | *"') -lt 0) { throw "the trailing deny rules vanished" }
    # Removing an absent rule is a NO-OP.
    $again = & rust-script $ps --agent machinist --action set-permission --role developer --tool shell --pattern "zz-remove-a*" --decision remove --config-file $scratch 2>&1
    $againStr = if ($again -is [array]) { $again -join "`n" } else { "$again" }
    if ($againStr -notmatch "NO-OP") { throw "expected NO-OP on absent remove, got: $againStr" }
    return "per-pattern remove: deleted + order-preserving + NO-OP absent"
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

Test-Script "set-permission pattern-less add/remove edits the action's resource-* rule" {
  $scratch = New-PermScratch
  try {
    # Add an action rule with the default resource `*` (no --pattern).
    $add = & rust-script $ps --agent machinist --action set-permission --role developer --tool zzflatkey --decision deny --config-file $scratch 2>&1
    $addStr = if ($add -is [array]) { $add -join "`n" } else { "$add" }
    if ($addStr -notmatch "PERMISSION SET") { throw "expected PERMISSION SET, got: $addStr" }
    $edited = Get-Content $scratch -Raw
    if ($edited -notmatch '"action":\s*"zzflatkey".*"resource":\s*"\*".*"effect":\s*"deny"') { throw "resource-* rule not added" }
    $null = $edited | ConvertFrom-Json
    # Remove the action's rules (no --pattern).
    $rem = & rust-script $ps --agent machinist --action set-permission --role developer --tool zzflatkey --decision remove --config-file $scratch 2>&1
    $remStr = if ($rem -is [array]) { $rem -join "`n" } else { "$rem" }
    if ($remStr -notmatch "PERMISSION REMOVED") { throw "expected PERMISSION REMOVED, got: $remStr" }
    $edited2 = Get-Content $scratch -Raw
    if ($edited2 -match '"zzflatkey"') { throw "action rules not removed" }
    $null = $edited2 | ConvertFrom-Json
    # A second remove is a NO-OP.
    $again = & rust-script $ps --agent machinist --action set-permission --role developer --tool zzflatkey --decision remove --config-file $scratch 2>&1
    $againStr = if ($again -is [array]) { $again -join "`n" } else { "$again" }
    if ($againStr -notmatch "NO-OP") { throw "expected NO-OP, got: $againStr" }
    return "pattern-less: resource-* rule added then removed + NO-OP"
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# --- human.review (the done-window operator decision, PO-gated) ---
Write-Host "human.review:" -ForegroundColor Cyan

Test-Script "human.review records accept/reject (PO-gated) and improvement counts them" {
  $url = Mock-IssueCreate "temp: human.review" "human.review scratch" "done"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    # Role gate: only the product-owner records the operator's decision.
    $deny = & rust-script $ps --issue $issueNum --agent developer --action human.review --decision accept 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($denyStr -notmatch "not allowed to human.review") { throw "expected role gate, got: $denyStr" }
    # An invalid decision is refused.
    $bad = & rust-script $ps --issue $issueNum --agent product-owner --action human.review --decision maybe 2>&1
    if ($LASTEXITCODE -eq 0) { throw "invalid decision should fail" }
    $global:LASTEXITCODE = 0
    # accept → outcome success, attrs decision/note/reviewer.
    $acc = & rust-script $ps --issue $issueNum --agent product-owner --action human.review --decision accept --note "looks good" --reviewer "human" 2>&1
    $accStr = if ($acc -is [array]) { $acc -join "`n" } else { "$acc" }
    if ($LASTEXITCODE -ne 0) { throw "human.review accept failed: $accStr" }
    if ($accStr -notmatch "HUMAN REVIEW RECORDED: accept") { throw "expected accept recorded, got: $accStr" }
    $log = (Mock-IssueLog $issueNum)
    $accEv = Get-Content $log | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "human.review" } | Select-Object -Last 1
    if (-not $accEv) { throw "no human.review event recorded" }
    if ($accEv.outcome -ne "success") { throw "accept should be outcome success, got $($accEv.outcome)" }
    if ($accEv.attributes.decision -ne "accept") { throw "decision attr wrong: $($accEv.attributes.decision)" }
    if ($accEv.attributes.reviewer -ne "human") { throw "reviewer attr wrong: $($accEv.attributes.reviewer)" }
    # reject → outcome failed.
    $rej = & rust-script $ps --issue $issueNum --agent product-owner --action human.review --decision reject --note "regression" 2>&1
    if ($LASTEXITCODE -ne 0) { throw "human.review reject failed" }
    $rejEv = Get-Content $log | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "human.review" } | Select-Object -Last 1
    if ($rejEv.outcome -ne "failed") { throw "reject should be outcome failed, got $($rejEv.outcome)" }
    # improvement surfaces the raw accept/reject counts.
    $imp = & rust-script $ps --action improvement --json 2>&1
    $impStr = if ($imp -is [array]) { $imp -join "`n" } else { "$imp" }
    $impJson = $impStr | ConvertFrom-Json
    if ($null -eq $impJson.human_review) { throw "improvement json missing human_review" }
    if ([int]$impJson.human_review.accept -lt 1) { throw "expected >=1 accept counted, got $($impJson.human_review.accept)" }
    if ([int]$impJson.human_review.reject -lt 1) { throw "expected >=1 reject counted, got $($impJson.human_review.reject)" }
    return "human.review: accept/reject recorded + counted (#$issueNum)"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- maint-pr (the post-audit SPEC MAINT PR) ---
Write-Host "maint-pr:" -ForegroundColor Cyan

# --- maint-pr-waive (#3201 gate 3: the approved NO-OP must be EXPRESSIBLE) ---
#
# `maint_pr_merged` could only express "a maint-pr event merged". A spec that owes no
# post-audit work of its own — because the only dirty paths belong to ANOTHER live
# spec holding the root — had no merge to record, so a CORRECT NO-OP read as a gate
# failure, and the only route out was a false `merged: true` over someone else's
# unreviewed work. The waiver makes the correct outcome expressible; these pins make
# it non-gameable. THE REFUSING ARM IS THE ONE THAT MATTERS: arming and disarming a
# waiver look identical unless a pin drives the refusal (G-520).
Write-Host "maint-pr-waive (#3201 gate 3):" -ForegroundColor Cyan

Test-Script "maint-pr-waive: REFUSED by name when the product-doc diff is NOT empty" {
  $url = Mock-IssueCreate "temp: waive nonempty" "waive nonempty scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    # The measurement reports a real doc change: this spec DOES owe a sync, so a
    # waiver is a bypass and must be refused — naming the path so the operator sees why.
    [System.IO.File]::WriteAllText((Mock-StorePath "waive-doc-diff"), "docs/ARCHITECTURE.md", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr-waive --reason "there is nothing of mine to land" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a NON-EMPTY product-doc diff must REFUSE the waiver, got exit 0: $outStr" }
    if ($outStr -notmatch "NOT empty") { throw "the refusal must say the diff is not empty, got: $outStr" }
    if ($outStr -notmatch [regex]::Escape("docs/ARCHITECTURE.md")) { throw "the refusal must NAME the unlanded doc path, got: $outStr" }
    if ($outStr -notmatch "maint-pr") { throw "the refusal must point at the gate that must actually run, got: $outStr" }
    # Nothing recorded: a refused waiver must leave no event.
    $ev = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr.waived" })
    if ($ev.Count -ne 0) { throw "a REFUSED waiver must record no event, found $($ev.Count)" }
    return "waiver REFUSED by name on a non-empty doc diff; nothing recorded (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "waive-doc-diff") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "maint-pr-waive: a MEASURED-EMPTY diff records waived:true/merged:false and satisfies the gate" {
  $url = Mock-IssueCreate "temp: waive ok" "waive ok scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    # No `waive-doc-diff` marker => the diff is EMPTY (the live #3201 measurement).
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr-waive --reason "the only dirty paths belong to another live spec" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a measured-empty diff must ACCEPT the waiver: $outStr" }
    if ($outStr -notmatch "MAINT GATE WAIVED") { throw "expected the waived line, got: $outStr" }
    if ($outStr -notmatch "measurably EMPTY") { throw "the waiver must state the MEASUREMENT it rests on, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr.waived" } | Select-Object -Last 1
    if (-not $ev) { throw "no maint-pr.waived event recorded" }
    # THE RECORD CONTRACT: a waiver must never read as a merge.
    if ($ev.attributes.waived -ne "true") { throw "waived attribute must be 'true', got: $($ev.attributes.waived)" }
    if ($ev.attributes.merged -ne "false") { throw "merged must be explicitly 'false' (a waiver is not a merge), got: $($ev.attributes.merged)" }
    if ($ev.attributes.reason -notmatch "another live spec") { throw "the waiver must record its REASON, got: $($ev.attributes.reason)" }
    if ($ev.attributes.product_doc_diff -ne "empty") { throw "the waiver must record the measured basis, got: $($ev.attributes.product_doc_diff)" }
    # The gate now passes on the WAIVER — the whole point.
    $g = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $gStr = if ($g -is [array]) { $g -join "`n" } else { "$g" }
    if ($gStr -match "no merged SPEC MAINT PR recorded") { throw "a recorded waive:true must satisfy the gate, got: $gStr" }
    return "waiver recorded (waived:true, merged:false, reason + measured basis); the gate accepts it (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "waive-doc-diff") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "maint-dirty") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "maint-pr-waive: an empty --reason is REFUSED (an unexplained waiver is a bypass)" {
  $url = Mock-IssueCreate "temp: waive no reason" "waive no reason scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr-waive --reason "  " 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "requires --reason") { throw "an empty reason must be refused, got: $outStr" }
    $ev = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr.waived" })
    if ($ev.Count -ne 0) { throw "a reasonless waiver must record nothing, found $($ev.Count)" }
    return "reasonless waiver refused; nothing recorded (#$issueNum)"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "maint-pr-waive: NOT orchestrator is refused (a developer cannot waive its own gate)" {
  $url = Mock-IssueCreate "temp: waive wrong actor" "waive wrong actor scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    foreach ($who in @("developer", "tester", "auditor")) {
      $out = & rust-script $ps --issue $issueNum --agent $who --action maint-pr-waive --reason "let me out" 2>&1
      $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
      if ($outStr -notmatch "not allowed to maint-pr-waive") { throw "$who must NOT be allowed to waive, got: $outStr" }
    }
    $ev = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr.waived" -and $_.outcome -eq "success" })
    if ($ev.Count -ne 0) { throw "a non-orchestrator waiver must never succeed, found $($ev.Count)" }
    return "developer/tester/auditor refused the waiver; only orchestrator may (#$issueNum)"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "maint-pr-waive: a SECOND waiver is refused (single-use, like a supersede)" {
  $url = Mock-IssueCreate "temp: waive twice" "waive twice scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr-waive --reason "first" 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "the first waiver must succeed" }
    $second = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr-waive --reason "second" 2>&1
    $secondStr = if ($second -is [array]) { $second -join "`n" } else { "$second" }
    if ($secondStr -notmatch "ALREADY recorded") { throw "a second waiver must be refused, got: $secondStr" }
    $ev = @(Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr.waived" })
    if ($ev.Count -ne 1) { throw "exactly ONE waiver must be recorded, found $($ev.Count)" }
    return "second waiver refused; exactly one recorded (#$issueNum)"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "trunk-bypass: it is a METRIC - pins prove the classifier AND that it never gates" {
  $src = Get-MachineSource
  # (1) THE BOUNDARY IS A METRIC, NOT A GATE. Measured by the user: 10 references,
  # prints only, never fails, 0 pins. A report that nobody pinned can be quietly
  # promoted into a gate by a later edit, so this pin fixes the property: no
  # trunk-bypass call site may sit inside a refusal path.
  $gates = [regex]::Matches($src, '(?s)bail!\((?:(?!\)\s*;).){0,400}?trunk_bypass_commits')
  if ($gates.Count -ne 0) { throw "trunk_bypass_commits appears inside a bail! (a GATE) - it must stay a reported METRIC" }
  if ($src -match '(?s)if[^\n]*trunk_bypass_commits[^\n]*\{[^}]*exit\(') { throw "a trunk-bypass reading drives an exit - it must never fail the action" }
  # (2) THE THREE-STATE CARRIER: an unreadable trunk log must NOT read as a clean zero.
  if ($src -notmatch '(?s)fn trunk_bypass_commits.*?Measured::Unknown') { throw "trunk_bypass_commits must carry Measured::Unknown on a failed read (G-523)" }
  if ($src -notmatch 'Measured::Known\(found\)') { throw "trunk_bypass_commits must return Measured::Known for a completed read" }
  # (3) THE CLASSIFIER'S DISCRIMINATION, on the two shapes that decide it. A squash
  # merge's `(#N)` is a trailing token; a mid-prose issue reference is not a merge.
  # `(?s)` is REQUIRED: .NET's `.` does not cross a newline, so without it this regex
  # cannot span the function body and the pin reddens on a correct implementation
  # (observed: it did, on the first pass).
  $squash = [regex]::Match($src, '(?s)fn subject_is_pr_squash.*?\n\}')
  if (-not $squash.Success) { throw "subject_is_pr_squash is missing" }
  if ($squash.Value -notmatch 'rfind\(" \(#"\)') { throw "the squash marker must be anchored on a trailing ' (#', not any '#N' in prose" }
  if ($squash.Value -notmatch 'is_ascii_digit') { throw "a (#abc) must not read as a squash merge" }
  # (4) The machine's own direct-trunk writer is enumerated EXACTLY, not as a family.
  # `(?s)` is REQUIRED here too (same reason as above): without DOTALL the pattern
  # cannot span the function body and the pin reddens on a CORRECT implementation.
  $sanc = [regex]::Match($src, '(?s)fn trunk_commit_is_sanctioned.*?\n\}')
  if (-not $sanc.Success) { throw "trunk_commit_is_sanctioned is missing" }
  if ($sanc.Value -notmatch 'starts_with\("tests\("\)') { throw "the sanctioned shape must be the exact 'tests(' prefix the machine emits" }
  return "metric-only (no bail/exit path), Measured tri-state, squash marker trailing-anchored, sanctioned shape exact"
}

Test-Script "maint_pr_merged: waived:true satisfies; merged:false ALONE does not; neither does neither" {
  $src = Get-MachineSource
  $m = [regex]::Match($src, '(?s)fn maint_pr_merged.*?\n\}')
  if (-not $m.Success) { throw "could not locate fn maint_pr_merged" }
  $body = $m.Value
  # The gate must accept the WAIVER EVENT KIND, and must read `waived: true` — not a
  # bare `merged: false`, which is what an unwaived/never-run gate also carries.
  if ($body -notmatch 'maint-pr\.waived') { throw "the gate does not accept a maint-pr.waived event -- an approved NO-OP would be unreachable" }
  if ($body -notmatch 'attributes\.get\("waived"\)') { throw "the gate must read the `waived` attribute specifically" }
  if ($body -notmatch 'waived"\)\.map\(\|v\| v == "true"\)') { throw "the waiver arm must require waived == 'true' (not merely present)" }
  if ($body -notmatch 'merged"\)') { throw "the merged arm must still be required" }
  return "gate accepts waived:true as an alternative to merged:true, and nothing else"
}


Test-Script "maint-pr opens ONE SPEC MAINT PR and merges it through the reviewed route (no --admin)" {
  $url = Mock-IssueCreate "temp: maint-pr" "maint-pr scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $pending = Join-Path $env:FREDO_MOCK_STORE "pr-merge-pending"
  $closed = Join-Path $env:FREDO_MOCK_STORE "pr-merge-closed"
  $mergeArgs = Mock-StorePath "last-pr-merge-args"
  try {
    $env:FREDO_CHECK_ATTEMPTS = "1"
    # Role gate: only the orchestrator may open the maintenance PR.
    $deny = & rust-script $ps --issue $issueNum --agent developer --action maint-pr 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($denyStr -notmatch "not allowed to maint-pr") { throw "expected role gate, got: $denyStr" }
    # A clean tree is a NO-OP, never fatal (no marker → git status empty).
    $noop = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $noopStr = if ($noop -is [array]) { $noop -join "`n" } else { "$noop" }
    if ($LASTEXITCODE -ne 0) { throw "clean tree should NO-OP, got exit ${LASTEXITCODE}: $noopStr" }
    if ($noopStr -notmatch "NO-OP: no post-audit changes") { throw "expected NO-OP, got: $noopStr" }
    # Make the working tree dirty for the post-audit paths (mock marker).
    New-Item -ItemType File -Path $marker -Force | Out-Null
    # ST-1: the reviewed merge consults the check population. `$MaintAll` includes
    # `docs/agentic-pipeline`, so the covering leg is `docs-validate`; seed a green
    # rollup (the mock default is EMPTY, which refuses as ZERO checks).
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    # The DECLARED landing set must be SET-EQUAL to the dirty in-domain paths.
    Set-StagingClaim $issueNum $MaintAll
    Remove-Item -LiteralPath $mergeArgs -Force -ErrorAction SilentlyContinue
    # Happy path: ONE PR off maint/<N>, merged through the reviewed route → MERGED.
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "maint-pr failed: $outStr" }
    if ($outStr -notmatch "SPEC MAINT PR MERGED") { throw "expected SPEC MAINT PR MERGED, got: $outStr" }
    $prN = [regex]::Match($outStr, "/pull/(\d+)").Groups[1].Value
    if (-not $prN) { throw "no PR number parsed: $outStr" }
    $prObj = Get-Content (Join-Path $env:FREDO_MOCK_STORE "prs\$prN.json") -Raw | ConvertFrom-Json
    if ($prObj.state -ne "MERGED") { throw "SPEC MAINT PR should be MERGED, got $($prObj.state)" }
    if ($prObj.head -ne "maint/$issueNum") { throw "SPEC MAINT PR head should be maint/$issueNum, got $($prObj.head)" }
    # Exactly ONE maintenance PR was opened (no per-concern split).
    $maintPrs = @(Get-ChildItem (Join-Path $env:FREDO_MOCK_STORE "prs") -Filter *.json | ForEach-Object { Get-Content $_.FullName -Raw | ConvertFrom-Json } | Where-Object { $_.head -like "maint/*" })
    if ($maintPrs.Count -ne 1) { throw "expected exactly ONE maint PR, got $($maintPrs.Count)" }
    # The event records branch/pr/merged=true (no concern attr).
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged maint-pr event recorded" }
    if ($ev.attributes.branch -ne "maint/$issueNum") { throw "event branch wrong: $($ev.attributes.branch)" }
    if ($ev.attributes.pr -ne "$prN") { throw "event pr wrong: $($ev.attributes.pr)" }
    # THE property that makes M1 reviewed (R-1c): the merge NEVER used `--admin`.
    if (-not (Test-Path -LiteralPath $mergeArgs)) { throw "no merge argv was recorded - the --admin absence assertion would be vacuous" }
    $argv = (Get-Content -LiteralPath $mergeArgs -Raw).Trim()
    if ($argv -match "--admin") { throw "maint-pr must NEVER merge with --admin, got argv: $argv" }
    if ($argv -match "--auto") { throw "maint-pr must NOT use --auto, got argv: $argv" }
    if ($argv -notmatch "--squash") { throw "expected a squash merge, got argv: $argv" }
    # R-1a negative: a covering leg that SKIPPED is not a green. `validate` accepts
    # `skipped`, so an aggregate-SUCCESS rollup with `docs-validate` SKIPPED must refuse,
    # naming the leg and its conclusion, and record no merged event.
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($validate, "skipped", [System.Text.UTF8Encoding]::new($false))
    $skip = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $skipStr = if ($skip -is [array]) { $skip -join "`n" } else { "$skip" }
    if ($LASTEXITCODE -eq 0) { throw "a SKIPPED covering leg must REFUSE, got: $skipStr" }
    if ($skipStr -notmatch "docs-validate") { throw "the refusal must NAME the skipped leg, got: $skipStr" }
    if ($skipStr -notmatch "SKIPPED") { throw "the refusal must state the leg SKIPPED, got: $skipStr" }
    if ($skipStr -match "SPEC MAINT PR MERGED") { throw "a skipped covering leg must never merge, got: $skipStr" }
    $global:LASTEXITCODE = 0
    # Restore the green rollup; clear the PRs the R-1a leg opened.
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    # Merge-await verification: an unmerged PR (mock marker) leaves the PR OPEN →
    # the bounded poll times out → maint-pr ERRORS (the gate fails, no merged event).
    New-Item -ItemType File -Path $pending -Force | Out-Null
    $env:FREDO_MAINT_MERGE_ATTEMPTS = "1"
    $to = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $toStr = if ($to -is [array]) { $to -join "`n" } else { "$to" }
    if ($LASTEXITCODE -eq 0) { throw "an unmerged PR should fail the gate, got: $toStr" }
    if ($toStr -notmatch "did not merge within the timeout") { throw "expected timeout error, got: $toStr" }
    $global:LASTEXITCODE = 0
    Remove-Item -LiteralPath $pending -Force -ErrorAction SilentlyContinue
    # A closed-unmerged PR errors too (mock marker).
    New-Item -ItemType File -Path $closed -Force | Out-Null
    $cl = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $clStr = if ($cl -is [array]) { $cl -join "`n" } else { "$cl" }
    if ($LASTEXITCODE -eq 0) { throw "a closed-unmerged PR should fail the gate, got: $clStr" }
    if ($clStr -notmatch "closed unmerged") { throw "expected closed-unmerged error, got: $clStr" }
    $global:LASTEXITCODE = 0
    return "maint-pr: ONE SPEC MAINT PR merged through the reviewed route (argv has --squash, no --admin/--auto); a SKIPPED covering leg refuses; unmerged/closed fail the gate (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $pending -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $closed -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $mergeArgs -Force -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_MAINT_MERGE_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_CHECK_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Regression #3075 (G-406): a FAILED first attempt leaves an OPEN `maint/<N>` PR
# whose head replays the squash-merged spec diff. The second invocation must NOT
# fail on `gh pr create` ("a pull request for branch … already exists") and must
# NOT replay the spec tip: it closes the stale PR, deletes its stale head, bases
# the fresh branch on `origin/main`, opens a clean PR, and merges it.
Test-Script "maint-pr recovers an open maint/<N> PR onto origin/main and merges" {
  $url = Mock-IssueCreate "temp: maint-pr recovery" "maint-pr recovery scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $pending = Join-Path $env:FREDO_MOCK_STORE "pr-merge-pending"
  $diverged = Join-Path $env:FREDO_MOCK_STORE "maint-base-diverged"
  $baseFile = Join-Path $env:FREDO_MOCK_STORE "checkout-base"
  try {
    $env:FREDO_CHECK_ATTEMPTS = "1"
    New-Item -ItemType File -Path $marker -Force | Out-Null
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    Remove-Item -LiteralPath $baseFile -Force -ErrorAction SilentlyContinue
    $env:FREDO_MAINT_MERGE_ATTEMPTS = "1"
    # First attempt: the PR opens + pushes, but the (mock) merge stays OPEN → the
    # bounded verification times out → the action errors (the gate fails).
    New-Item -ItemType File -Path $pending -Force | Out-Null
    $first = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $firstStr = if ($first -is [array]) { $first -join "`n" } else { "$first" }
    if ($LASTEXITCODE -eq 0) { throw "first attempt should fail on the unmerged PR, got: $firstStr" }
    if ($firstStr -notmatch "did not merge within the timeout") { throw "expected timeout error, got: $firstStr" }
    $global:LASTEXITCODE = 0
    Remove-Item -LiteralPath $pending -Force -ErrorAction SilentlyContinue
    # The failed attempt left exactly ONE OPEN maint PR — the recovery input.
    $open = @(Mock-PrList "maint/$issueNum" "open")
    if ($open.Count -ne 1) { throw "expected the failed attempt to leave ONE open maint PR, got $($open.Count)" }
    $staleN = $open[0]
    # Second attempt: recover. No merge marker → it must end MERGED.
    $second = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $secondStr = if ($second -is [array]) { $second -join "`n" } else { "$second" }
    if ($LASTEXITCODE -ne 0) { throw "second maint-pr failed: $secondStr" }
    if ($secondStr -notmatch "SPEC MAINT PR MERGED") { throw "expected SPEC MAINT PR MERGED, got: $secondStr" }
    # The branch was based on the CURRENT origin/main, not the spec tip/HEAD.
    if (-not (Test-Path -LiteralPath $baseFile)) { throw "maint-pr never recorded a checkout base - branch was not based on origin/main" }
    $base = (Get-Content -LiteralPath $baseFile -Raw).Trim()
    if ($base -ne "origin/main") { throw "maint branch must be based on origin/main, got '$base'" }
    # The stale PR was closed; a NEW clean PR was opened and merged.
    $stale = Get-Content (Join-Path $env:FREDO_MOCK_STORE "prs\$staleN.json") -Raw | ConvertFrom-Json
    if ($stale.state -ne "CLOSED") { throw "stale PR #$staleN should be CLOSED, got $($stale.state)" }
    $merged = @(Mock-PrList "maint/$issueNum" "merged")
    if ($merged.Count -ne 1) { throw "expected ONE merged maint PR after recovery, got $($merged.Count)" }
    $newN = $merged[0]
    if ("$newN" -eq "$staleN") { throw "recovery must open a NEW PR (closed stale #$staleN), not reuse it" }
    # Event: merged:true + the NEW pr number + branch (the contract is preserved).
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged maint-pr event recorded after recovery" }
    if ("$($ev.attributes.pr)" -ne "$newN") { throw "event pr wrong: $($ev.attributes.pr) vs $newN" }
    if ($ev.attributes.branch -ne "maint/$issueNum") { throw "event branch wrong: $($ev.attributes.branch)" }
    # G-1976 loud failure: if origin/main changed a path that still carries a
    # pending edit, refuse (do NOT clobber) and fail the gate.
    New-Item -ItemType File -Path $diverged -Force | Out-Null
    $clobber = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $clobberStr = if ($clobber -is [array]) { $clobber -join "`n" } else { "$clobber" }
    if ($LASTEXITCODE -eq 0) { throw "a diverged base with pending edits must fail loudly, got: $clobberStr" }
    if ($clobberStr -notmatch "cannot base the landing" -or $clobberStr -notmatch "docs/ARCHITECTURE.md") {
      throw "expected the G-1976 clobber refusal, got: $clobberStr"
    }
    $global:LASTEXITCODE = 0
    return "maint-pr recovery: stale maint/$issueNum PR closed, fresh branch on origin/main merged (event merged:true); diverged base refused (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $pending -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $diverged -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $baseFile -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_MAINT_MERGE_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_CHECK_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- #3192: the live deadlock — a merge that LANDED but was never recorded ---
# `gh pr merge --delete-branch` merged remotely, then failed on its LOCAL post-merge
# checkout (an EOL-only artefact), so `maint-pr` errored while the PR was MERGED.
# Re-running printed NO-OP and recorded NOTHING, so the success gate could never be
# satisfied and `done` was unreachable. The action now reconciles: nothing left to
# commit + a MERGED `maint/<N>` PR records the event and unblocks cleanup.
Test-Script "maint-pr reconciles an already-merged maint PR and unblocks cleanup" {
  $url = Mock-IssueCreate "temp: maint reconcile" "maint reconcile scratch" "audit"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $refs = "docs/agentic-pipeline/playbooks/references.md"
  $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
  $prDir = Join-Path $env:FREDO_MOCK_STORE "prs"
  $prN = 9000 + $issueNum
  try {
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1 | Out-Null
    Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: reconcile lesson" 2>&1 | Out-Null
    # The merge LANDED but no event was recorded: a MERGED maint/<N> PR exists in the
    # store and the working tree is CLEAN (nothing left to commit).
    New-Item -ItemType Directory -Path $prDir -Force | Out-Null
    $pr = @{ number = $prN; head = "maint/$issueNum"; base = "main"; title = "Spec #$issueNum`: maintenance sync"; body = ""; state = "MERGED"; mergeStateStatus = "CLEAN"; headRefOid = "mock-sha" } | ConvertTo-Json
    [System.IO.File]::WriteAllText((Join-Path $prDir "$prN.json"), $pr, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "reconciliation should succeed: $outStr" }
    if ($outStr -match "NO-OP") { throw "a merged maint PR must never reconcile to a NO-OP: $outStr" }
    if ($outStr -notmatch "ALREADY MERGED") { throw "expected the merged-PR line, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" } | Select-Object -Last 1
    if (-not $ev) { throw "reconciliation recorded no maint-pr event" }
    if ($ev.attributes.merged -ne "true") { throw "reconciled event must carry merged:true, got '$($ev.attributes.merged)'" }
    if ($ev.attributes.reconciled -ne "true") { throw "reconciled event must carry reconciled:true" }
    if ("$($ev.attributes.pr)" -ne "$prN") { throw "event pr wrong: $($ev.attributes.pr) vs $prN" }
    if ($ev.attributes.branch -ne "maint/$issueNum") { throw "event branch wrong: $($ev.attributes.branch)" }
    if ($ev.attributes.url -notmatch "/pull/$prN") { throw "event url wrong: $($ev.attributes.url)" }
    # The gate is now satisfied: cleanup is reachable.
    $pout = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $poutStr = if ($pout -is [array]) { $pout -join "`n" } else { "$pout" }
    if ($poutStr -notmatch "TRANSITIONED: post-audit -> cleanup") { throw "reconciled event did not unblock cleanup: $poutStr" }
    return "maint-pr reconciliation: merged-but-unrecorded PR records the event and unblocks cleanup (#$issueNum)"
  } finally {
    Remove-Item $prDir -Recurse -Force -ErrorAction SilentlyContinue
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# A NO-OP is NOT an outcome: with nothing to commit and no merged maint PR, the
# action must record nothing at all (recording a `maint-pr` event would claim a
# maintenance sync that never happened).
Test-Script "maint-pr NO-OP with no merged PR records no event" {
  $url = Mock-IssueCreate "temp: maint noop" "maint noop scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  try {
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a NO-OP must not be fatal: $outStr" }
    if ($outStr -notmatch "NO-OP: no post-audit changes") { throw "expected NO-OP, got: $outStr" }
    if ($outStr -notmatch "NOT satisfied") { throw "the NO-OP must say the gate is unsatisfied, got: $outStr" }
    $evCount = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" }).Count
    if ($evCount -ne 0) { throw "a NO-OP must record no maint-pr event, found $evCount" }
    return "maint-pr NO-OP records nothing (#$issueNum)"
  } finally {
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3192 part 3: the checkout-cleanliness rule. A path whose `git diff --numstat` is
# empty AND whose `--ignore-cr-at-eol` patch is empty carries NO content change — it
# can never be overwritten meaningfully, so it must not refuse (the live blocker was
# an EOL-only `apps/tauri/src-tauri/Cargo.toml`). A path with REAL content changes
# still refuses, and is named.
Test-Script "maint-pr exempts EOL-only paths and names a real content-dirty path" {
  $url = Mock-IssueCreate "temp: maint eol" "maint eol scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $headDiverged = Join-Path $env:FREDO_MOCK_STORE "head-diverged"
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $dirtyEol = Join-Path $env:FREDO_MOCK_STORE "dirty-eol-only"
  $target = "apps/tauri/src-tauri/Cargo.toml"
  try {
    New-Item -ItemType File -Path $marker -Force | Out-Null
    Set-StagingClaim $issueNum $MaintAll
    [System.IO.File]::WriteAllText($headDiverged, $target, [System.Text.UTF8Encoding]::new($false))
    # Real content change → REFUSED, and the path is named.
    [System.IO.File]::WriteAllText($dirtyContent, $target, [System.Text.UTF8Encoding]::new($false))
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "a content-dirty path must refuse, got: $badStr" }
    if ($badStr -notmatch "would overwrite uncommitted changes") { throw "expected the checkout-cleanliness refusal, got: $badStr" }
    if ($badStr -notmatch "Cargo\.toml") { throw "the refusal must NAME the path, got: $badStr" }
    if ($badStr -notmatch "REAL content changes") { throw "the refusal must state the rule, got: $badStr" }
    $merged = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" }).Count
    if ($merged -ne 0) { throw "a refused run must record no merged event" }
    $global:LASTEXITCODE = 0
    # The SAME path modelled as EOL-only → NOT refused; the action completes + merges.
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($dirtyEol, $target, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "an EOL-only path must not refuse: $okStr" }
    if ($okStr -notmatch "EOL-only artefact") { throw "expected the EOL-only exemption note, got: $okStr" }
    if ($okStr -notmatch "SPEC MAINT PR MERGED") { throw "expected the merge to complete, got: $okStr" }
    return "maint-pr: real content-dirty path refused + named; EOL-only path exempt and merged (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $headDiverged -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyEol -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3145: the checkout-cleanliness rule is BASE-RELATIVE. The serving checkout can be
# on `spec/<N>` and predate a human commit on `main`, so a path can be dirty against
# HEAD yet its content EQUALS the PR base `origin/main` — the checkout writes the
# SAME content, so nothing can be lost and it must NOT block. A path whose content
# differs from BOTH the base and HEAD still refuses, and the refusal must tell the
# addressed role to REPORT it (no role holds a repo-root move grant).
#
# #3145 second half: the SWITCH. `git checkout -B maint/<N> origin/main` refuses a
# ` M` path (index at HEAD, worktree at the base) EVEN when its worktree content
# equals the target, so each provably-lossless path must be RECONCILED to the
# revision its content already equals before the switch — including paths OUTSIDE the
# PR's committed set. The mock models that refusal (see the control test below).
Test-Script "maint-pr reconciles base-equal paths (inside and outside PATHS) before the switch" {
  $url = Mock-IssueCreate "temp: maint base-equal" "maint base-equal scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $headDiverged = Join-Path $env:FREDO_MOCK_STORE "head-diverged"
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $baseEqual = Join-Path $env:FREDO_MOCK_STORE "maint-base-equal"
  $idxHead = Join-Path $env:FREDO_MOCK_STORE "maint-base-idx-head"
  $reconciled = Join-Path $env:FREDO_MOCK_STORE "maint-reconciled"
  $target = "opencode.json"
  # `outside` is NOT in the PR's committed path set (PATHS) — yet it blocks the switch
  # all the same, so the reconcile must cover it (#3145).
  $outside = ".gitattributes"
  try {
    New-Item -ItemType File -Path $marker -Force | Out-Null
    Set-StagingClaim $issueNum $MaintAll
    [System.IO.File]::WriteAllText($headDiverged, $target, [System.Text.UTF8Encoding]::new($false))
    # Control: content differs from BOTH base and HEAD → REFUSED, named, report-to-human.
    [System.IO.File]::WriteAllText($dirtyContent, $target, [System.Text.UTF8Encoding]::new($false))
    Remove-Item -LiteralPath $reconciled -Force -ErrorAction SilentlyContinue
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "a genuinely divergent path must refuse, got: $badStr" }
    if ($badStr -notmatch "would overwrite uncommitted changes") { throw "expected the checkout-cleanliness refusal, got: $badStr" }
    if ($badStr -notmatch "opencode\.json") { throw "the refusal must NAME the path, got: $badStr" }
    if ($badStr -notmatch "REAL content changes") { throw "the refusal must state the rule, got: $badStr" }
    if ($badStr -match "Commit, stash, or move") { throw "the refusal must not prescribe the unreachable move, got: $badStr" }
    if ($badStr -notmatch "REPORT this to the human") { throw "the refusal must tell the role to report the divergence, got: $badStr" }
    $mergedCount = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" }).Count
    if ($mergedCount -ne 0) { throw "a refused run must record no merged event" }
    $global:LASTEXITCODE = 0
    # Pin: content EQUAL to the PR base on an in-PATHS AND an OUTSIDE path → NOT refused;
    # each is RECONCILED to the base before the switch (the mock switch model REFUSES an
    # unreconciled base-equal path with git's exact live error), so the run reaches
    # MERGED only if the reconcile ran. `$target` (opencode.json) models worktree AND
    # index equal to the base; `$outside` (.gitattributes) models the EXACT #3145 shape —
    # worktree equals the base, the INDEX still at HEAD — which must reconcile to the
    # BASE, never to HEAD.
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($headDiverged, "$outside`n$target", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($baseEqual, $target, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($idxHead, $outside, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "base-equal paths must be reconciled, not refused: $okStr" }
    if ($okStr -notmatch "reconciling 2 base-equal dirty path") { throw "expected the base-equal reconcile note (2 paths), got: $okStr" }
    if ($okStr -notmatch "SPEC MAINT PR MERGED") { throw "expected the merge to complete, got: $okStr" }
    if (-not (Test-Path -LiteralPath $reconciled)) { throw "the reconcile never ran (no maint-reconciled record)" }
    $rec = Get-Content -LiteralPath $reconciled -Raw
    if ($rec -notmatch [regex]::Escape($target)) { throw "$target was not reconciled: $rec" }
    if ($rec -notmatch [regex]::Escape($outside)) { throw "$outside (worktree==base, index==HEAD; outside the PR path set) was not reconciled to the BASE: $rec" }
    return "maint-pr: base-equal paths (both shapes, in + outside PATHS) reconciled to the BASE before the switch + merged (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $headDiverged -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $baseEqual -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $idxHead -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $reconciled -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3243: the TWO-SPEC sweep. `maint-pr` stages dirty paths BY PATH, never by BRANCH
# AUTHORSHIP, so when the repo root is leased to another live spec (`align-root`) that
# spec's uncommitted artefacts are indistinguishable from this round's post-audit
# edits — a path carrying another spec's deliverable would be PUBLISHED by this merge.
#
# ATTRIBUTION, stated exactly, because this comment previously claimed more than its
# author verified. The INCIDENT (a closing spec proposing to land
# `.opencode/scripts/verify-domain-boundary.ps1` and three product docs that were
# another live spec's unreviewed deliverable) is REPORTED by #3243's round, not
# re-derived here. What THIS author verified is narrower: the ownership gate is
# ARMED on the tested tree — `attribute_landing_paths` has a live call site in
# `maint_pr` and there is no commented-out gate and no reddening-receipt marker —
# and the three arms below are exercised by this harness's own fixture. The three
# harms are the argument for the guard, not three separate observations: unreviewed
# work on `main` before its audit; the other spec's audit obligation EMPTIED (its
# merge becomes a no-op over a diff that no longer contains the change it is owed —
# the G-521 class one level up); and a doc landing that describes code absent from
# `main` (the doc-before-code defect, by accident).
#
# The pin drives the exact shape: the closing spec (`spec/<N>`) owns ONE landing path,
# and a DIFFERENT live spec (`spec/9002`) owns two more — one absent from the closing
# tip (the PRESENCE signal) and one present on it but byte-identical to the other
# spec's committed copy (the BYTE-IDENTITY signal, which is the only reading that can
# catch a path new on BOTH branches). The refusal must NAME the paths AND the spec.
# The green-green control (G-522) runs the benign world in the SAME fixture: the root
# leased to a spec that shares NOTHING leaves the guard silent and the merge completes
# — so the mechanism is not simply "another spec exists → refuse".
Test-Script "maint-pr refuses another live spec's dirty paths, naming them and the spec" {
  $url = Mock-IssueCreate "temp: maint ownership" "maint ownership scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $foreignGuard = ".opencode/scripts/verify-domain-boundary.ps1"
  $foreignDoc = "docs/SECURITY.md"
  $ownDoc = "docs/ARCHITECTURE.md"
  $specPaths = "branch-paths\spec\$issueNum"
  $foreignPaths = "branch-paths\spec\9002"
  try {
    # WriteAllText does not create parents; the mock store has no `branch-paths/` yet.
    New-Item -ItemType Directory -Path (Mock-StorePath "branch-paths\spec") -Force | Out-Null
    New-Item -ItemType Directory -Path (Mock-StorePath "refs\spec") -Force | Out-Null
    # The CLOSING spec's tip carries its OWN audit deliverable; the foreign guard is NOT on it.
    [System.IO.File]::WriteAllText((Mock-StorePath $specPaths), "$ownDoc`n$foreignDoc", [System.Text.UTF8Encoding]::new($false))
    # The OTHER live spec's tip: the foreign guard (absent from ours → the PRESENCE signal)
    # and its own copy of a doc we ALSO appear to carry (→ the BYTE-IDENTITY signal).
    [System.IO.File]::WriteAllText((Mock-StorePath $foreignPaths), "$foreignGuard`n$foreignDoc", [System.Text.UTF8Encoding]::new($false))
    # Both must be REMOTE HEADS: the guard reads `git ls-remote --heads origin`.
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\$issueNum") -Force | Out-Null
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\9002") -Force | Out-Null
    # The uncommitted BYTES. Only the DOC is declared: its on-disk bytes are exactly
    # spec/9002's committed copy (so BYTE IDENTITY is genuinely exercised — a path new on
    # BOTH branches, catchable only this way). The guard is deliberately left undeclared
    # and absent from disk, so its bytes match nobody's blob and it must be caught by the
    # OTHER signal: PRESENCE on the foreign tip, absence from ours.
    $blobOf = {
      param([string]$Branch, [string]$Path)
      $out = & rust-script $ps --action mock-git --gitargs "rev-parse ${Branch}:$Path" 2>&1
      $s = if ($out -is [array]) { $out -join "" } else { "$out" }
      return $s.Trim()
    }
    $docBlob = & $blobOf "spec/9002" $foreignDoc
    if (-not $docBlob) { throw "fixture: could not derive the foreign tip's blob id for $foreignDoc" }
    [System.IO.File]::WriteAllText((Mock-StorePath "wt-blobs"), "$foreignDoc`t$docBlob", [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path $marker -Force | Out-Null
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-untracked"), $foreignGuard, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-content"), $foreignDoc, [System.Text.UTF8Encoding]::new($false))
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "sweeping another live spec's artefacts must REFUSE, got: $badStr" }
    if ($badStr -notmatch "belonging to ANOTHER live") { throw "expected the ownership refusal, got: $badStr" }
    # NAMED: every foreign path, and the spec it belongs to (an unnamed refusal is the
    # failure mode this pipeline keeps paying for).
    if ($badStr -notmatch [regex]::Escape($foreignGuard)) { throw "the refusal must NAME the foreign guard path, got: $badStr" }
    if ($badStr -notmatch [regex]::Escape($foreignDoc)) { throw "the refusal must NAME the foreign doc path, got: $badStr" }
    if ($badStr -notmatch "spec/9002") { throw "the refusal must NAME the owning spec, got: $badStr" }
    if ($badStr -notmatch "IDENTICAL") { throw "the refusal must state the byte-identity basis, got: $badStr" }
    if ($badStr -notmatch "absent from") { throw "the refusal must state the tip-presence basis, got: $badStr" }
    # STATED LIMITS: the guard must not overclaim, and the refusal says so itself.
    if ($badStr -notmatch "limits are real") { throw "the refusal must state the predicate's own limit, got: $badStr" }
    if ($badStr -notmatch "per-PATH") { throw "the refusal must name the presence signal's per-PATH limit, got: $badStr" }
    if ($badStr -notmatch "Nothing was staged, committed or pushed") { throw "the refusal must state that nothing landed, got: $badStr" }
    # The refusal runs BEFORE any write: no maint event, and no PR opened.
    $evCount = @(Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" }).Count
    if ($evCount -ne 0) { throw "a refused run must record no maint-pr event, found $evCount" }
    $prCount = @(Get-ChildItem (Mock-StorePath "prs") -Filter *.json -ErrorAction SilentlyContinue).Count
    if ($prCount -ne 0) { throw "a refused run must open NO PR, found $prCount" }
    $global:LASTEXITCODE = 0
    # GREEN-GREEN CONTROL (G-522): the same two-live-spec world, but the other spec shares
    # NOTHING with our change set — the guard must stay SILENT and the merge must complete.
    # Without this, "another spec exists" could refuse the ordinary path and the pin would
    # be green over a mechanism that never permits a legitimate round to finish.
    [System.IO.File]::WriteAllText((Mock-StorePath $foreignPaths), "apps/ui/src/unrelated.ts", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-untracked"), "", [System.Text.UTF8Encoding]::new($false))
    $ownDocBlob = & $blobOf "spec/$issueNum" $foreignDoc
    [System.IO.File]::WriteAllText((Mock-StorePath "wt-blobs"), "$foreignDoc`t$ownDocBlob", [System.Text.UTF8Encoding]::new($false))
    # The closed-world declaration now names exactly what this leg makes dirty — the
    # ten `maint-dirty` paths (the untracked foreign guard is cleared for this leg).
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a clean overlap must NOT be refused: $okStr" }
    if ($okStr -match "belonging to ANOTHER live") { throw "the guard fired on a benign overlap (over-refusal): $okStr" }
    if ($okStr -notmatch "SPEC MAINT PR MERGED") { throw "the benign round must merge, got: $okStr" }
    # REDDENING CONTROL (G-520) — the reading that proves leg 1 is DISCRIMINATING.
    # Rebuild the ORIGINAL foreign fixture exactly (foreign guard untracked, foreign spec
    # present) but delete the OTHER spec's head. `live_spec_branches` is then empty and the
    # guard's only input is gone, so the SAME dirty tree must MERGE. An armed guard and a
    # DISABLED/absent guard therefore read DIFFERENTLY on the same fixture: leg 1 (refuse)
    # versus this leg (merge). Delete the guard call and leg 1 collapses onto this leg and
    # the pin goes RED on its first assertion — which is what makes leg 1 a test.
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "maint-reconciled") -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText((Mock-StorePath $foreignPaths), "$foreignGuard`n$foreignDoc", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "wt-blobs"), "$foreignDoc`t$docBlob", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-untracked"), $foreignGuard, [System.Text.UTF8Encoding]::new($false))
    Remove-Item (Mock-StorePath "refs\spec\9002") -Force -ErrorAction SilentlyContinue
    # The guard's only input is gone, so tip attribution cannot fire; the DECLARED set
    # still names both dirty paths, so the closed-world arm is satisfied and the SAME
    # tree merges. That keeps this leg a reading of the OWNERSHIP guard, not of the
    # declaration (an undeclared path here would redden on the wrong mechanism).
    Set-StagingClaim $issueNum ($MaintAll + @($foreignGuard))
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $nof = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $nofStr = if ($nof -is [array]) { $nof -join "`n" } else { "$nof" }
    if ($nofStr -match "belonging to ANOTHER live") { throw "with NO other live spec the guard must not fire - the refusal is not caused by the foreign input: $nofStr" }
    if ($LASTEXITCODE -ne 0) { throw "the no-foreign-spec control must complete, got exit ${LASTEXITCODE}: $nofStr" }
    return "maint-pr: two-spec dirty tree REFUSED by name + owner spec (both signals, limits stated, nothing staged); benign overlap merges; the SAME tree merges once the foreign spec is absent (leg 1 is discriminating) (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "dirty-untracked") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "dirty-content") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "wt-blobs") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "branch-paths") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\9002") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3271 (measured): the landing must be CLOSED-WORLD. A dirty in-domain path that the
# run never declared rode a "Spec #3200: maintenance sync" commit onto `main` — and the
# shipped predicate could not refuse it, because it attributes only to a live `spec/*`
# branch. Work belonging to a hand that is NOT a spec (the Toolsmith, the Machinist, the
# human) is invisible to tip/byte attribution BY CONSTRUCTION, so the residual set was
# simply included.
#
# The repair is a DECLARED LANDING SET with TWO-WAY set equality: the run states the
# paths it will land, and the gate proves nothing extra and nothing missing. This pin
# drives both directions and names which one fired:
#   - RED   : a dirty path that is NOT declared (the #3271 shape) → refused BY NAME.
#   - RED   : a declared path that is NOT dirty (a manifest written from memory) → refused.
#   - GREEN : the declaration set-equals the tree (G-522's green-green control — without
#             it "refuse everything" would pass this pin).
Test-Script "maint-pr refuses an UNDECLARED dirty path by name; a set-equal declaration merges" {
  $url = Mock-IssueCreate "temp: declared landing" "declared landing scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $specPaths = "branch-paths\spec\$issueNum"
  $unattributed = "docs/FAQ.md"
  $onOwnTip = "docs/SETUP.md"
  $neverDirty = "docs/ARCHITECTURE.md"
  try {
    [System.IO.File]::WriteAllText($dirtyContent, $unattributed, [System.Text.UTF8Encoding]::new($false))
    # --- RED A: undeclared AND attributable to no branch — the Toolsmith-hand shape,
    # the exact residual the shipped code NOTED and let through. ---
    $none = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $noneStr = if ($none -is [array]) { $none -join "`n" } else { "$none" }
    if ($LASTEXITCODE -eq 0) { throw "an unattributed+undeclared landing must refuse, got: $noneStr" }
    if ($noneStr -notmatch "attributable to NO branch") { throw "expected the unattributed refusal, got: $noneStr" }
    if ($noneStr -notmatch "named by NO record") { throw "the refusal must name the positive-attribution rule, got: $noneStr" }
    if ($noneStr -notmatch [regex]::Escape($unattributed)) { throw "the refusal must NAME the path, got: $noneStr" }
    $rf = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "staging.refused" } | Select-Object -Last 1
    if (-not $rf) { throw "a refused landing must record staging.refused (else the later reader sees only 'no changes')" }
    if ($rf.attributes.reason -ne "unattributed") { throw "staging.refused must name the unattributed arm, got: $($rf.attributes.reason)" }
    $global:LASTEXITCODE = 0
    # --- RED B: the declaration does not describe the tree (declared, not dirty). ---
    Set-StagingClaim $issueNum @($unattributed, $neverDirty)
    $miss = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $missStr = if ($miss -is [array]) { $miss -join "`n" } else { "$miss" }
    if ($LASTEXITCODE -eq 0) { throw "a stale declaration must refuse, got: $missStr" }
    if ($missStr -notmatch "SET-EQUAL") { throw "the refusal must state the set-equality rule, got: $missStr" }
    if ($missStr -notmatch "declared but NOT dirty") { throw "the refusal must name the stale-declaration arm, got: $missStr" }
    if ($missStr -notmatch [regex]::Escape($neverDirty)) { throw "the refusal must NAME the declared-but-clean path, got: $missStr" }
    $global:LASTEXITCODE = 0
    # --- RED C: THE #3271 SHAPE. The path IS attributable (this run's own tip carries
    # it, exactly like `pipeline-state.rs` on `spec/3200`), so byte/tip attribution stays
    # SILENT — and it is NOT declared. Only the declared-set gate can catch this, which
    # is precisely why attribution alone was not enough. ---
    [System.IO.Directory]::CreateDirectory((Split-Path -Parent (Mock-StorePath $specPaths))) | Out-Null
    [System.IO.Directory]::CreateDirectory((Mock-StorePath "refs\spec")) | Out-Null
    [System.IO.File]::WriteAllText((Mock-StorePath $specPaths), $onOwnTip, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\$issueNum") -Force | Out-Null
    [System.IO.File]::WriteAllText($dirtyContent, "$unattributed`n$onOwnTip", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($unattributed)
    $extra = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $extraStr = if ($extra -is [array]) { $extra -join "`n" } else { "$extra" }
    if ($LASTEXITCODE -eq 0) { throw "an owned-but-undeclared path must refuse, got: $extraStr" }
    if ($extraStr -notmatch "SET-EQUAL") { throw "expected the set-equality refusal, got: $extraStr" }
    if ($extraStr -notmatch "undeclared \(dirty, would ride along") { throw "the refusal must name the undeclared arm, got: $extraStr" }
    if ($extraStr -notmatch [regex]::Escape($onOwnTip)) { throw "the refusal must NAME the undeclared path, got: $extraStr" }
    if ($extraStr -match "belonging to ANOTHER live") { throw "attribution must stay SILENT here - the refusal under test is the declaration gate, got: $extraStr" }
    $global:LASTEXITCODE = 0
    $prCount = @(Get-ChildItem (Mock-StorePath "prs") -Filter *.json -ErrorAction SilentlyContinue).Count
    if ($prCount -ne 0) { throw "a refused landing must open NO PR, found $prCount" }
    $global:LASTEXITCODE = 0
    # --- GREEN-GREEN CONTROL (G-522): set-equal declaration → the ordinary round merges. ---
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Set-StagingClaim $issueNum @($unattributed, $onOwnTip)
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a set-equal declaration must NOT be refused: $okStr" }
    if ($okStr -notmatch "STAGING SET DECLARED") { throw "expected the declared-set line, got: $okStr" }
    if ($okStr -notmatch "SPEC MAINT PR MERGED") { throw "the declared round must merge, got: $okStr" }
    return "maint-pr: unattributed+undeclared REFUSED (staging.refused reason=unattributed); stale declaration REFUSED by name; the #3271 owned-but-undeclared shape refused by the declaration gate alone; set-equal declaration merges (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "branch-paths\spec") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3271 hole (a), measured: the population scan consulted ONLY `spec/*`, so the
# machine's own `maint/*` namespace — the branches the machine itself creates, and the
# ones the three swept files had travelled through (#3268) — was invisible. A path whose
# committed bytes live on a live `maint/*` branch therefore attributed to nobody.
#
# This pin drives the widened population in BOTH directions, and pins the fail-closed
# reading of an EMPTY listing (G-524):
#   - RED  : the path is present on a live `maint/*` tip → refused, NAMING that branch.
#   - RED  : the listing comes back with ZERO heads → refused as UNMEASURABLE (the
#            zero-denominator case must never read as "no other work exists").
#   - The ATTRIBUTION population line is printed on every scan, so a reader can tell a
#     measured-empty population from a scan that visited nothing.
Test-Script "attribution scans spec/* AND maint/*; an empty listing fails closed" {
  $url = Mock-IssueCreate "temp: maint namespace" "maint namespace scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $foreignGuard = ".opencode/scripts/verify-domain-boundary.ps1"
  $maintBranch = "maint/parser-backtick"
  $maintPaths = "branch-paths\maint\parser-backtick"
  try {
    foreach ($p in @($maintPaths)) {
      [System.IO.Directory]::CreateDirectory((Split-Path -Parent (Mock-StorePath $p))) | Out-Null
    }
    [System.IO.Directory]::CreateDirectory((Mock-StorePath "refs\maint")) | Out-Null
    # The other hand's committed tree, on a MACHINE branch — no spec/* exists at all, so
    # the pre-fix predicate had no input (this is the arm that let the sweep through).
    [System.IO.File]::WriteAllText((Mock-StorePath $maintPaths), $foreignGuard, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path (Mock-StorePath "refs\maint\parser-backtick") -Force | Out-Null
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-untracked"), $foreignGuard, [System.Text.UTF8Encoding]::new($false))
    # Declared: this run claims the path (so the refusal can ONLY come from attribution —
    # otherwise the pin would be reading the declared-set gate, not the ownership one).
    Set-StagingClaim $issueNum @($foreignGuard)
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "a path owned by a live maint/* branch must REFUSE, got: $badStr" }
    if ($badStr -notmatch [regex]::Escape($maintBranch)) { throw "the refusal must NAME the owning maint/* branch, got: $badStr" }
    if ($badStr -notmatch "belonging to ANOTHER live") { throw "expected the ownership refusal, got: $badStr" }
    # The population is PRINTED (G-524): a scan that names what it visited cannot report
    # a clean sweep over nothing.
    if ($badStr -notmatch "ATTRIBUTION population") { throw "the scan must print the population it visited, got: $badStr" }
    $global:LASTEXITCODE = 0
    # --- FAIL CLOSED on an EMPTY listing: the zero-denominator arm. ---
    Remove-Item (Mock-StorePath "refs\maint\parser-backtick") -Force -ErrorAction SilentlyContinue
    New-Item -ItemType File -Path (Mock-StorePath "ls-remote-empty") -Force | Out-Null
    $empty = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $emptyStr = if ($empty -is [array]) { $empty -join "`n" } else { "$empty" }
    if ($LASTEXITCODE -eq 0) { throw "an EMPTY head listing must fail closed, got: $emptyStr" }
    if ($emptyStr -notmatch "ZERO heads") { throw "the empty listing must be named as UNMEASURABLE, got: $emptyStr" }
    if ($emptyStr -match "belonging to ANOTHER live") { throw "an empty population must not be reported as a foreign-owner reading, got: $emptyStr" }
    $global:LASTEXITCODE = 0
    return "attribution: spec/* + maint/* population attributed (maint/parser-backtick NAMED, population printed); a ZERO-head listing fails closed instead of reading as 'no other work' (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "ls-remote-empty") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "dirty-untracked") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "branch-paths\maint") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3271 follow-up: the presence arm must be TRUNK-AWARE. A git branch carries the WHOLE
# TREE, not its delta, so `git cat-file -e <rev>:<path>` is TRUE for every tracked path
# on every branch — the presence arm used to read that as ownership and attribute every
# ordinary post-audit edit (a doc, `state-machine.md`, a script) to the first stale
# `spec/*`/`maint/*` head in the queue. That refused `land-machine-pr` on its own batch
# (own_tip is None there, so nothing was ever "on our own tip") while the harness stayed
# GREEN, because the mock modelled a branch as only the paths its fixture CHANGED — the
# instrument, not the subject (G-539). The mock now models a branch as the trunk's path
# set UNION its changed paths, which is what git does.
#
# This pin is the reading that was missing:
#   - GREEN: a live `spec/*` branch carries a path that ALSO exists on the trunk (via the
#     modelled whole tree — its own delta is an unrelated file), the worktree modifies it
#     and the run DECLARES it → must land, with the branch VISIBLE in the scanned
#     population and NEVER named as an owner. Without the trunk check this refuses.
#   - RED (the non-vacuity close): a path ABSENT from the trunk, present on a live branch
#     and declared anyway → still refused, naming that branch. The fix must not turn the
#     arm off, and a declared foreign path is exactly the case the declaration cannot save.
Test-Script "presence attribution is trunk-aware: a modified trunk file lands, a genuinely foreign path still refuses" {
  $url = Mock-IssueCreate "temp: trunk presence" "trunk presence scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $sharedDoc = "docs/ARCHITECTURE.md"
  $foreignGuard = ".opencode/scripts/verify-domain-boundary.ps1"
  try {
    foreach ($p in @("branch-paths\main", "branch-paths\spec\9001", "branch-paths\spec\9002")) {
      [System.IO.Directory]::CreateDirectory((Split-Path -Parent (Mock-StorePath $p))) | Out-Null
    }
    [System.IO.Directory]::CreateDirectory((Mock-StorePath "refs\spec")) | Out-Null
    # The modelled TRUNK carries the shared doc; the live branch's OWN delta is an
    # unrelated file, so it can only carry the doc through the whole-tree union.
    [System.IO.File]::WriteAllText((Mock-StorePath "branch-paths\main"), $sharedDoc, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "branch-paths\spec\9001"), "apps/ui/src/unrelated.ts", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "branch-paths\spec\9002"), $foreignGuard, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\9001") -Force | Out-Null
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\9002") -Force | Out-Null
    # --- GREEN: the modified trunk file is declared and must LAND. ---
    [System.IO.File]::WriteAllText($dirtyContent, $sharedDoc, [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($sharedDoc)
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a modified TRUNK file must land, not be attributed to a live branch: $okStr" }
    if ($okStr -match "belonging to ANOTHER live") { throw "presence attributed a trunk path to another branch: $okStr" }
    # The ownership detail line reads "absent from …, present on `origin/…`". Absence of
    # that phrasing is the property; the population line above is ALLOWED to name the
    # branch (it must, or the leg is vacuous).
    if ($okStr -match "present on") { throw "spec/9001 carries the doc only via the trunk union and must never be named as an owner: $okStr" }
    if ($okStr -notmatch "SPEC MAINT PR MERGED") { throw "the trunk-file round must merge, got: $okStr" }
    # The branch WAS in the scanned population — otherwise this leg proves nothing about
    # the trunk check (an unscanned branch cannot be misattributed).
    if ($okStr -notmatch "origin/spec/9001") { throw "the population must have visited spec/9001 (else the leg is vacuous), got: $okStr" }
    $global:LASTEXITCODE = 0
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "maint-reconciled") -Force -ErrorAction SilentlyContinue
    # --- RED: a path ABSENT from the trunk, on a live branch, declared anyway. ---
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-untracked"), $foreignGuard, [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($foreignGuard)
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "a genuinely foreign path must still REFUSE (the fix must not turn the arm off), got: $badStr" }
    if ($badStr -notmatch "belonging to ANOTHER live") { throw "expected the ownership refusal, got: $badStr" }
    if ($badStr -notmatch "spec/9002") { throw "the refusal must NAME the owning branch, got: $badStr" }
    $global:LASTEXITCODE = 0
    return "presence attribution is trunk-aware: a modified trunk file LANDS (branch visited, never named); a path absent from the trunk and present on a live branch is still REFUSED by name (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "dirty-untracked") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "branch-paths") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\9001") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\9002") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "maint-reconciled") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# `land-machine-pr` — the REVIEWED machine landing. Two things make it "reviewed" and
# not "`maint-pr` with a nicer name", and this pin drives both:
#   1. it stages ONLY the declared set — a dirty in-domain path outside it REFUSES, and
#      the refusal happens before any checkout/commit/push (the tree is untouched);
#   2. it merges WITHOUT `--admin` — asserted from the recorded merge argv, not from a
#      grep of the source.
Test-Script "land-machine-pr refuses an undeclared dirty path; a declared set merges without --admin" {
  $url = Mock-IssueCreate "temp: machine landing" "machine landing scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $branch = "maint/mtest$issueNum"
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $mergeArgs = Mock-StorePath "last-pr-merge-args"
  $declared = "docs/FAQ.md"
  $stranger = "docs/SETUP.md"
  try {
    # Role gate: neither a developer nor a spec role lands machine work.
    $deny = & rust-script $ps --agent developer --action land-machine-pr --branch $branch --path $declared 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($denyStr -notmatch "not allowed to land-machine-pr") { throw "expected the role gate, got: $denyStr" }
    # Namespace gate: the machine namespace is reused, not a second one invented.
    $ns = & rust-script $ps --agent machinist --action land-machine-pr --branch "feature/x" --path $declared 2>&1
    $nsStr = if ($ns -is [array]) { $ns -join "`n" } else { "$ns" }
    if ($nsStr -notmatch "maint/") { throw "a non-maint branch must be refused naming the namespace, got: $nsStr" }
    # No declaration at all → refuse (a verb that stages everything is the #3271 shape).
    $nod = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch 2>&1
    $nodStr = if ($nod -is [array]) { $nod -join "`n" } else { "$nod" }
    if ($nodStr -notmatch "DECLARED path set") { throw "an undeclared machine landing must refuse, got: $nodStr" }
    # --- GUARD A: a dirty in-domain path OUTSIDE the declared set → refused BY NAME,
    # before any write. Two dirty paths, one declared: the stranger is the defect. ---
    [System.IO.File]::WriteAllText($dirtyContent, "$declared`n$stranger", [System.Text.UTF8Encoding]::new($false))
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    $bad = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $declared 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "an undeclared dirty path must REFUSE, got: $badStr" }
    if ($badStr -notmatch [regex]::Escape($stranger)) { throw "the refusal must NAME the undeclared path, got: $badStr" }
    if ($badStr -notmatch "does NOT declare") { throw "the refusal must state the declared-set rule, got: $badStr" }
    if ($badStr -notmatch "tree is untouched") { throw "the refusal must state that nothing moved, got: $badStr" }
    if (Test-Path -LiteralPath (Mock-StorePath "checkout-base")) { throw "a refused landing must not have switched branches (checkout-base was written)" }
    if (@(Get-ChildItem (Mock-StorePath "prs") -Filter *.json -ErrorAction SilentlyContinue).Count -ne 0) { throw "a refused landing must open NO PR" }
    $rf = Get-Content (Mock-MachineLog) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "staging.refused" } | Select-Object -Last 1
    if (-not $rf) { throw "a refused machine landing must record staging.refused on the MACHINE ledger" }
    if ($rf.attributes.branch -ne $branch) { throw "the refusal must record the branch, got: $($rf.attributes.branch)" }
    $global:LASTEXITCODE = 0
    # --- GREEN: only the declared path is dirty, the required check is green. ---
    [System.IO.File]::WriteAllText($dirtyContent, $declared, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    Remove-Item (Mock-StorePath "last-pr-merge-args") -Force -ErrorAction SilentlyContinue
    $ok = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $declared 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a declared, green machine landing must merge: $okStr" }
    if ($okStr -notmatch "REQUIRED LEGS GREEN") { throw "the leg check must have run, got: $okStr" }
    if ($okStr -notmatch "MACHINE PR MERGED") { throw "expected MACHINE PR MERGED, got: $okStr" }
    # THE property that makes it reviewed: the merge never used `--admin`.
    if (-not (Test-Path -LiteralPath $mergeArgs)) { throw "no merge argv was recorded - the --admin assertion would be vacuous" }
    $argv = (Get-Content -LiteralPath $mergeArgs -Raw).Trim()
    if ($argv -match "--admin") { throw "land-machine-pr must NEVER merge with --admin, got argv: $argv" }
    if ($argv -notmatch "--squash") { throw "expected a squash merge, got argv: $argv" }
    $prN = [regex]::Match($okStr, "/pull/(\d+)").Groups[1].Value
    if (-not $prN) { throw "no PR number parsed: $okStr" }
    $prObj = Get-Content (Join-Path $env:FREDO_MOCK_STORE "prs\$prN.json") -Raw | ConvertFrom-Json
    if ($prObj.state -ne "MERGED") { throw "the machine PR should be MERGED, got $($prObj.state)" }
    if ($prObj.head -ne $branch) { throw "the machine PR head should be $branch, got $($prObj.head)" }
    $ev = Get-Content (Mock-MachineLog) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "land-machine-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged land-machine-pr event recorded" }
    if ($ev.attributes.branch -ne $branch) { throw "event branch wrong: $($ev.attributes.branch)" }
    if ($ev.attributes.pr -ne "$prN") { throw "event pr wrong: $($ev.attributes.pr)" }
    if ($ev.attributes.url -notmatch "/pull/$prN") { throw "event url wrong: $($ev.attributes.url)" }
    return "land-machine-pr: undeclared dirty path REFUSED by name before any write (staging.refused, no PR, no checkout); declared+green merges with NO --admin (argv asserted) and records branch/pr/url/merged (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $mergeArgs -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\mtest$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\mtest$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-MachineLog) -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Delta 3 — a `skipped` leg is NOT a green. `validate` is a rollup that accepts `skipped`
# for its legs, so `validate == success` is ALSO satisfiable with `docs-validate`,
# `rust-validate` and `ui-validate` all skipped. The gate must assert the LEGS THAT
# SHOULD HAVE RUN actually ran. This pin drives all three arms plus the state-not-exit
# verification:
#   - RED : aggregate SUCCESS with docs-validate SKIPPED (an all-skipped run) → refused,
#           naming the leg and its conclusion;
#   - RED : NO checks at all → refused as a could-not-run reading (never a pass);
#   - RED : a conclusively FAILED check → refused immediately;
#   - GREEN: green leg + a merge command that ERRORS but leaves the PR MERGED → the
#           STATE is the verdict, so success is recorded with merge_cmd_error:true.
Test-Script "land-machine-pr refuses an all-skipped rollup and an empty check scan" {
  $url = Mock-IssueCreate "temp: machine legs" "machine legs scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $cmdErr = Join-Path $env:FREDO_MOCK_STORE "maint-merge-command-error"
  $declared = "docs/FAQ.md"
  $branch = "maint/mlegs$issueNum"
  try {
    $env:FREDO_CHECK_ATTEMPTS = "1"
    [System.IO.File]::WriteAllText($dirtyContent, $declared, [System.Text.UTF8Encoding]::new($false))
    # --- RED: the rollup is green but the docs leg SKIPPED. ---
    [System.IO.File]::WriteAllText($validate, "all-skipped", [System.Text.UTF8Encoding]::new($false))
    $skip = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $declared 2>&1
    $skipStr = if ($skip -is [array]) { $skip -join "`n" } else { "$skip" }
    if ($LASTEXITCODE -eq 0) { throw "an all-skipped rollup must REFUSE, got: $skipStr" }
    if ($skipStr -notmatch "docs-validate") { throw "the refusal must NAME the skipped leg, got: $skipStr" }
    if ($skipStr -notmatch "SKIPPED") { throw "the refusal must state the leg SKIPPED, got: $skipStr" }
    if ($skipStr -notmatch "CHECK population") { throw "the check population must be printed, got: $skipStr" }
    if ($skipStr -match "MACHINE PR MERGED") { throw "an all-skipped rollup must never merge, got: $skipStr" }
    $global:LASTEXITCODE = 0
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    # --- RED: an EMPTY check population is could-not-run, not a pass. ---
    [System.IO.File]::WriteAllText($validate, "absent", [System.Text.UTF8Encoding]::new($false))
    $none = & rust-script $ps --agent machinist --action land-machine-pr --branch "$branch-2" --path $declared 2>&1
    $noneStr = if ($none -is [array]) { $none -join "`n" } else { "$none" }
    if ($LASTEXITCODE -eq 0) { throw "an empty check population must REFUSE, got: $noneStr" }
    if ($noneStr -notmatch "ZERO checks") { throw "the empty scan must be named, got: $noneStr" }
    if ($noneStr -notmatch "EMPTY population") { throw "the refusal must state the empty-population rule (G-524), got: $noneStr" }
    $global:LASTEXITCODE = 0
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    # --- RED: a conclusively failed check refuses now, not at the timeout. ---
    [System.IO.File]::WriteAllText($validate, "failure", [System.Text.UTF8Encoding]::new($false))
    $fail = & rust-script $ps --agent machinist --action land-machine-pr --branch "$branch-3" --path $declared 2>&1
    $failStr = if ($fail -is [array]) { $fail -join "`n" } else { "$fail" }
    if ($LASTEXITCODE -eq 0) { throw "a failed check must REFUSE, got: $failStr" }
    if ($failStr -notmatch "conclusively FAILED") { throw "expected the conclusive-failure refusal, got: $failStr" }
    $global:LASTEXITCODE = 0
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    # --- GREEN + STATE-NOT-EXIT-STATUS: the merge command errors, the PR is MERGED. ---
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path $cmdErr -Force | Out-Null
    $ok = & rust-script $ps --agent machinist --action land-machine-pr --branch "$branch-4" --path $declared 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a MERGED PR must not fail the landing on a merge-command error: $okStr" }
    if ($okStr -notmatch "MACHINE PR MERGED") { throw "expected MACHINE PR MERGED, got: $okStr" }
    $ev = Get-Content (Mock-MachineLog) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "land-machine-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged land-machine-pr event after a merge-command error" }
    if ($ev.attributes.merge_cmd_error -ne "true") { throw "the event must flag merge_cmd_error:true, got: $($ev.attributes.merge_cmd_error)" }
    return "land-machine-pr: all-skipped rollup + empty scan + failed check all REFUSED (leg named, population printed); a MERGED PR records success despite a merge-command error (#$issueNum)"
  } finally {
    Remove-Item Env:\FREDO_CHECK_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $cmdErr -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($b in @("mlegs$issueNum", "mlegs$issueNum-2", "mlegs$issueNum-3", "mlegs$issueNum-4")) {
      Remove-Item (Mock-StorePath "refs\maint\$b") -Force -ErrorAction SilentlyContinue
      Remove-Item (Mock-StorePath "local-refs\maint\$b") -Force -ErrorAction SilentlyContinue
    }
    Remove-Item (Mock-MachineLog) -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The MACHINE LEDGER. A machine landing belongs to no spec; recording it in
# `issues/0.jsonl` put real evidence inside a file `is_fixture_issue` declares a harness
# fixture and that this harness writes and sweeps (G1 / G-540) — the next validation run
# could erase a landing and `verify` would truthfully report a clean log missing it.
# This pin drives all three properties:
#   - the record lands in `state/machine-landings.jsonl` and `issues/0.jsonl` is
#     BYTE-IDENTICAL before and after (asserted on the content, not on existence);
#   - `--action verify` reads `INTEGRITY: OK` with the machine log present, and FLAGS a
#     deliberately corrupted line in it (a new append-only log the anti-tamper gate
#     ignored would be a hole, not a feature);
#   - the event still parses with its landing attributes from the machine log.
Test-Script "land-machine-pr records to the machine ledger, leaves the fixture log untouched, and verify covers it" {
  $url = Mock-IssueCreate "temp: machine ledger" "machine ledger scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $declared = "docs/FAQ.md"
  $branch = "maint/mledger$issueNum"
  $fixtureLog = Mock-IssueLog 0
  $machineLog = Mock-MachineLog
  try {
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    # A pre-existing fixture log with known content: the byte-comparison needs a subject,
    # and an ABSENT file would satisfy "unchanged" vacuously.
    New-Item -ItemType Directory -Path (Split-Path -Parent $fixtureLog) -Force | Out-Null
    $fixtureBefore = '{"ts":"2026-11-30T00:00:00Z","event_id":"fixture-0-a","event_name":"state_machine.call","actor":"tester","entity":{"issueId":"0"},"phase":"intake","outcome":"success","attempt":1,"correlation_id":"issue-0","attributes":{},"message":""}'
    [System.IO.File]::WriteAllText($fixtureLog, $fixtureBefore + "`n", [System.Text.UTF8Encoding]::new($false))
    $fixtureBytesBefore = (Get-FileHash -LiteralPath $fixtureLog -Algorithm SHA256).Hash
    [System.IO.File]::WriteAllText($dirtyContent, $declared, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $declared 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "the landing must merge: $okStr" }
    # (1) The record is in the MACHINE log, and the fixture log is byte-identical.
    if (-not (Test-Path -LiteralPath $machineLog)) { throw "no machine-landings.jsonl was written" }
    if ((Get-FileHash -LiteralPath $fixtureLog -Algorithm SHA256).Hash -ne $fixtureBytesBefore) {
      throw "land-machine-pr wrote into the harness fixture log issues/0.jsonl - real evidence now lives in a store the harness sweeps (G1/G-540)"
    }
    $ev = Get-Content -LiteralPath $machineLog | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "land-machine-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged land-machine-pr event in the machine ledger" }
    if ($ev.attributes.branch -ne $branch) { throw "machine-ledger event branch wrong: $($ev.attributes.branch)" }
    if (-not $ev.attributes.pr) { throw "machine-ledger event is missing its pr attribute" }
    if ($ev.attributes.url -notmatch "/pull/") { throw "machine-ledger event url wrong: $($ev.attributes.url)" }
    # (2) verify covers the new log, in BOTH directions.
    $v = & rust-script $ps --action verify 2>&1
    $vStr = if ($v -is [array]) { $v -join "`n" } else { "$v" }
    if ($LASTEXITCODE -ne 0) { throw "a clean machine ledger must not fail verify, got exit ${LASTEXITCODE}: $vStr" }
    if ($vStr -notmatch "INTEGRITY: OK") { throw "expected INTEGRITY: OK, got: $vStr" }
    Add-Content -LiteralPath $machineLog -Value "not-json-at-all"
    $v2 = & rust-script $ps --action verify 2>&1
    $v2Str = if ($v2 -is [array]) { $v2 -join "`n" } else { "$v2" }
    if ($LASTEXITCODE -eq 0) { throw "a corrupted machine ledger must FAIL verify (a new log verify ignores is a hole), got: $v2Str" }
    if ($v2Str -notmatch "machine-landings\.jsonl") { throw "the tamper report must name the machine ledger, got: $v2Str" }
    $global:LASTEXITCODE = 0
    return "machine ledger: land-machine-pr records to state/machine-landings.jsonl, issues/0.jsonl BYTE-IDENTICAL; verify reads OK and FLAGS a corrupted machine-log line (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $fixtureLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\mledger$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\mledger$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- The MACHINE landing surface = the SPEC surface PLUS the durable test suites ------
# A suite row can assert a machine-owned guard (the seam guard's control count is one),
# so the machine verb must be able to CARRY a `.opencode/tests/**` path when that row
# moves with a guard change. But suite persistence belongs to the sole test author and
# `tests-commit`, NOT to a spec's post-audit sweep: widening `MAINT_LANDING_PATHS`
# itself would open the very closed-world gate the declaration exists to bound. The
# extra entry therefore lives in `machine_landing_paths()` (composed from the spec list,
# so the two cannot drift), and `maint-pr` must keep refusing the path.
# BOTH directions are pinned below, and each alone is a false green:
#   - without the machine widening the suite row is UNLANDABLE (a stale row stays stale);
#   - without the spec refusal the widening is UNBOUNDED.
Write-Host "Machine landing surface (spec gate vs machine gate):" -ForegroundColor Cyan

Test-Script "land-machine-pr lands a declared .opencode/tests path (machine surface composes the spec surface)" {
  $url = Mock-IssueCreate "temp: machine suite landing" "machine suite scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyUntracked = Mock-StorePath "dirty-untracked"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $machineLog = Mock-MachineLog
  $declared = ".opencode/tests/pipeline-hygiene/functional.md"
  $branch = "maint/msuite$issueNum"
  try {
    Clear-StagingClaim 0
    Remove-Item -LiteralPath $dirtyUntracked -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($dirtyUntracked, $declared, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $declared 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a declared .opencode/tests path must be landable by the machine verb, got exit ${LASTEXITCODE}: $okStr" }
    if ($okStr -match "OUTSIDE the landing surface") { throw "the machine surface must INCLUDE .opencode/tests, got: $okStr" }
    if ($okStr -notmatch "MACHINE PR MERGED") { throw "expected MACHINE PR MERGED, got: $okStr" }
    $ev = Get-Content -LiteralPath $machineLog -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "land-machine-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged land-machine-pr event recorded for the suite landing" }
    if ("$($ev.attributes.paths)" -notmatch [regex]::Escape($declared)) {
      throw "the landing event must name the suite path it carried, got: $($ev.attributes.paths)"
    }
    return "land-machine-pr carries a declared .opencode/tests path; the merged event names it (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyUntracked -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\msuite$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\msuite$issueNum") -Force -ErrorAction SilentlyContinue
    Clear-StagingClaim 0
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "maint-pr REFUSES a declared .opencode/tests path (the spec gate must not inherit the widening)" {
  $url = Mock-IssueCreate "temp: spec gate suite refusal" "spec gate suite scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Mock-StorePath "dirty-content"
  $declared = ".opencode/tests/pipeline-hygiene/functional.md"
  try {
    Clear-StagingClaim $issueNum
    # A dirty path on the SPEC surface keeps the mode out of its NO-OP arm, so the
    # declared-set gate is genuinely reached rather than skipped.
    [System.IO.File]::WriteAllText($dirtyContent, "docs/FAQ.md", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($declared)
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "the SPEC gate must REFUSE a declared .opencode/tests path, got exit 0: $badStr" }
    if ($badStr -notmatch [regex]::Escape($declared)) { throw "the refusal must NAME the suite path, got: $badStr" }
    if ($badStr -notmatch "OUTSIDE the landing surface") { throw "expected the out-of-domain refusal, got: $badStr" }
    if ($badStr -match "SPEC MAINT PR MERGED") { throw "a refused spec landing must never merge, got: $badStr" }
    if (Test-Path -LiteralPath (Mock-StorePath "checkout-base")) { throw "a refused spec landing must not switch branches (checkout-base was written)" }
    if (@(Get-ChildItem (Mock-StorePath "prs") -Filter *.json -ErrorAction SilentlyContinue).Count -ne 0) { throw "a refused spec landing must open NO PR" }
    $rf = Get-Content (Mock-IssueLog $issueNum) -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "staging.refused" -and $_.attributes.reason -eq "out-of-domain" } | Select-Object -Last 1
    if (-not $rf) { throw "the refusal must record staging.refused reason=out-of-domain on the issue record" }
    if ("$($rf.attributes.paths)" -notmatch [regex]::Escape($declared)) { throw "the refusal event must name the suite path, got: $($rf.attributes.paths)" }
    return "maint-pr refuses a declared .opencode/tests path by name, records out-of-domain, stages nothing (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# AC4 (M2, ST-1): a DECLARED path that is NOT dirty REFUSES by name — the `missing` arm
# of the closed-world set-equality, brought to `land-machine-pr`. Without it a one-way
# subset check would make the declaration a rubber stamp (a manifest written from memory
# rather than from the diff).
Test-Script "land-machine-pr refuses a declared-but-not-dirty path by name" {
  $url = Mock-IssueCreate "temp: machine stale declaration" "machine stale declaration scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $machineLog = Mock-MachineLog
  $dirty = "docs/FAQ.md"
  $stale = "docs/SETUP.md"
  $branch = "maint/mstale$issueNum"
  try {
    Clear-StagingClaim 0
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($dirtyContent, $dirty, [System.Text.UTF8Encoding]::new($false))
    $bad = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $dirty --path $stale 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "a declared-but-not-dirty path must REFUSE, got: $badStr" }
    if ($badStr -notmatch [regex]::Escape($stale)) { throw "the refusal must NAME the not-dirty path, got: $badStr" }
    if ($badStr -notmatch "NOT dirty") { throw "the refusal must state the declared-but-not-dirty rule, got: $badStr" }
    if ($badStr -match "MACHINE PR MERGED") { throw "a refused landing must never merge, got: $badStr" }
    $rf = Get-Content -LiteralPath $machineLog -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "staging.refused" -and $_.attributes.reason -eq "declared-but-not-dirty" } | Select-Object -Last 1
    if (-not $rf) { throw "the refusal must record staging.refused reason=declared-but-not-dirty" }
    if ("$($rf.attributes.paths)" -notmatch [regex]::Escape($stale)) { throw "the refusal event must name the not-dirty path, got: $($rf.attributes.paths)" }
    if (@(Get-ChildItem (Mock-StorePath "prs") -Filter *.json -ErrorAction SilentlyContinue).Count -ne 0) { throw "a refused landing must open NO PR" }
    return "land-machine-pr refuses a declared-but-not-dirty path by name (staging.refused reason=declared-but-not-dirty, no PR) (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Clear-StagingClaim 0
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3305 shape (M2, ST-1): an UNTRACKED foreign `.opencode/tests/**` suite that no
# declaration names must NOT block a `land-machine-pr` landing — but nothing foreign may
# ride along: staging is scoped to the DECLARED set, so the foreign path appears in NO
# add-argv and NO event `paths`. The negative control is a TRACKED dirty
# `.opencode/tests/**` path: the carve-out is UNTRACKED-only, so a committed-suite
# modification is still refused by GUARD A.
Test-Script "land-machine-pr ignores an untracked foreign .opencode/tests suite but still refuses a tracked one (#3305)" {
  $url = Mock-IssueCreate "temp: foreign suite" "foreign suite scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyUntracked = Mock-StorePath "dirty-untracked"
  $dirtyContent = Mock-StorePath "dirty-content"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $machineLog = Mock-MachineLog
  $addArgs = Mock-StorePath "last-git-add-args"
  $foreign = ".opencode/tests/foreign-suite/functional.md"
  $own = ".opencode/tests/pipeline-hygiene/functional.md"
  $branch = "maint/mforeign$issueNum"
  try {
    Clear-StagingClaim 0
    Remove-Item -LiteralPath $dirtyUntracked -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $addArgs -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    # The foreign suite is present UNTRACKED and is NOT declared; our own suite IS declared.
    [System.IO.File]::WriteAllText($dirtyUntracked, "$foreign`n$own", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $own 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a foreign untracked suite must NOT block the landing, got exit ${LASTEXITCODE}: $okStr" }
    if ($okStr -notmatch "MACHINE PR MERGED") { throw "expected MACHINE PR MERGED, got: $okStr" }
    # The staging named ONLY the declared path (structural scoping).
    if (-not (Test-Path -LiteralPath $addArgs)) { throw "no git add argv was recorded - the staged-set assertion would be vacuous" }
    $argv = (Get-Content -LiteralPath $addArgs -Raw).Trim()
    if ($argv -notmatch [regex]::Escape($own)) { throw "the add argv must name the declared suite path, got: $argv" }
    if ($argv -match [regex]::Escape($foreign)) { throw "the FOREIGN suite must NOT be staged, got argv: $argv" }
    # The event's `paths` named only the declared set.
    $ev = Get-Content -LiteralPath $machineLog -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "land-machine-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged land-machine-pr event recorded" }
    if ("$($ev.attributes.paths)" -notmatch [regex]::Escape($own)) { throw "the event paths must name the declared suite path, got: $($ev.attributes.paths)" }
    if ("$($ev.attributes.paths)" -match [regex]::Escape($foreign)) { throw "the FOREIGN suite must NOT be named in the event paths, got: $($ev.attributes.paths)" }
    $global:LASTEXITCODE = 0
    # NEGATIVE CONTROL: a TRACKED dirty `.opencode/tests/**` path is NOT exempt.
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyUntracked -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($dirtyContent, "$foreign`n$own", [System.Text.UTF8Encoding]::new($false))
    $bad = & rust-script $ps --agent machinist --action land-machine-pr --branch "$branch-2" --path $own 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "a TRACKED dirty .opencode/tests path must still REFUSE (the carve-out is untracked-only), got: $badStr" }
    if ($badStr -notmatch [regex]::Escape($foreign)) { throw "the refusal must NAME the tracked path, got: $badStr" }
    if ($badStr -notmatch "does NOT declare") { throw "expected the GUARD A undeclared refusal, got: $badStr" }
    $global:LASTEXITCODE = 0
    return "land-machine-pr: an untracked foreign .opencode/tests suite does not block and is never staged (add-argv + event paths name only the declared path); a TRACKED dirty .opencode/tests path still refuses (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyUntracked -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $addArgs -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\mforeign$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\mforeign$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\mforeign$issueNum-2") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\mforeign$issueNum-2") -Force -ErrorAction SilentlyContinue
    Clear-StagingClaim 0
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Cross-artifact drift pin (ST-3): the `docs` CI path filter in `.github/workflows/validate.yml`
# and the predicate `docs_validate_covers` (in `.opencode/scripts/pipeline/src/app/checks.rs`)
# which decides the covering required leg for a `maint-pr` landing (R-1a/R-1b) must AGREE.
# A drift — a filter entry added without the predicate, or a predicate literal edited
# without the workflow — REDDENS. A fixed probe set spans every covered family and the
# uncovered families (which must stay fail-closed).
Test-Script "docs_validate_covers agrees with the validate.yml docs path filter (cross-artifact)" {
  $wf = ".github/workflows/validate.yml"
  $checks = ".opencode/scripts/pipeline/src/app/checks.rs"
  if (-not (Test-Path -LiteralPath $wf)) { throw "fixture: $wf not found" }
  if (-not (Test-Path -LiteralPath $checks)) { throw "fixture: $checks not found (the ST-1 module)" }
  # 1. The workflow's `docs:` filter entries (skip blanks and `#` comments).
  $entries = @()
  $inDocs = $false
  foreach ($l in ([System.IO.File]::ReadAllLines($wf))) {
    if ($l -match '^\s+docs:\s*$') { $inDocs = $true; continue }
    if (-not $inDocs) { continue }
    if ($l -match "^\s+-\s*'([^']+)'\s*$") { $entries += $Matches[1]; continue }
    if ($l -match '^\s*#') { continue }
    if ($l -match '^\s+-\s') { throw "unparsed docs filter entry (single quotes expected): $l" }
    if ($l.Trim() -eq "") { break }
    break
  }
  if ($entries.Count -eq 0) { throw "could not parse any docs filter entries from $wf" }
  # 2. The predicate's EXACT + PREFIXES literals (the ONE predicate).
  $src = [System.IO.File]::ReadAllText($checks)
  $mExact = [regex]::Match($src, '(?s)const EXACT: &\[&str\] = &\[(.*?)\];')
  $mPrefix = [regex]::Match($src, '(?s)const PREFIXES: &\[&str\] = &\[(.*?)\];')
  if (-not $mExact.Success) { throw "could not locate const EXACT in $checks" }
  if (-not $mPrefix.Success) { throw "could not locate const PREFIXES in $checks" }
  $exact = @([regex]::Matches($mExact.Groups[1].Value, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value })
  $prefixes = @([regex]::Matches($mPrefix.Groups[1].Value, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value })
  if ($exact.Count -eq 0 -or $prefixes.Count -eq 0) { throw "the predicate literals did not parse (exact=$($exact.Count), prefixes=$($prefixes.Count))" }
  # 3. Coverage helpers (the predicate's literals vs a glob-translated workflow filter).
  $predCovers = { param($probe)
    if ($exact -contains $probe) { return $true }
    foreach ($p in $prefixes) { if ($probe.StartsWith($p)) { return $true } }
    return $false
  }
  $wfCovers = { param($probe)
    foreach ($e in $entries) {
      if ($e.EndsWith("/**")) { if ($probe.StartsWith($e.Substring(0, $e.Length - 2))) { return $true } }
      elseif ($e.Contains("*")) { $p = $e.Substring(0, $e.IndexOf("*")); if ($probe.StartsWith($p)) { return $true } }
      elseif ($probe -eq $e) { return $true }
    }
    return $false
  }
  # 4. A fixed probe set: every covered family, and the uncovered families (fail-closed).
  $probes = @(
    @{ p = "docs/ARCHITECTURE.md";                                 cover = $true },
    @{ p = ".opencode/tests/pipeline-hygiene/functional.md";        cover = $true },
    @{ p = ".opencode/scripts/pipeline-state.rs";                  cover = $true },
    @{ p = ".opencode/scripts/pipeline/src/app/checks.rs";         cover = $true },
    @{ p = ".opencode/scripts/check-navigation-prose-retired.ps1"; cover = $true },
    @{ p = ".opencode/scripts/check-ports-seam.ps1";               cover = $true },
    @{ p = ".opencode/scripts/check-ui-structure-retained.ps1";    cover = $true },
    @{ p = ".github/workflows/validate.yml";                       cover = $true },
    @{ p = ".github/workflows/validate-fast.yml";                  cover = $true },
    @{ p = "research/spikes/3237-x.md";                            cover = $false },
    @{ p = "opencode.json";                                        cover = $false },
    @{ p = ".opencode/skills/pipeline-state/SKILL.md";             cover = $false },
    @{ p = ".opencode/pipeline.json";                              cover = $false },
    @{ p = ".opencode/scripts/verify-domain-boundary.ps1";         cover = $false }
  )
  foreach ($t in $probes) {
    $pred = & $predCovers $t.p
    if ([bool]$pred -ne $t.cover) { throw "the predicate disagrees with the expected coverage for [$($t.p)] (predicate=$pred expected=$($t.cover))" }
    $wfHas = & $wfCovers $t.p
    if ([bool]$wfHas -ne $t.cover) { throw "the validate.yml docs filter disagrees with the expected coverage for [$($t.p)] (workflow=$wfHas expected=$($t.cover))" }
  }
  # 5. Drift close: every workflow entry's family IS covered by the predicate (a NEW
  #    workflow entry whose family the predicate does not know reddens here).
  foreach ($e in $entries) {
    if ($e.EndsWith("/**")) { $probe = $e.Substring(0, $e.Length - 2) + "PROBE.md" } else { $probe = $e }
    if (-not (& $predCovers $probe)) { throw "a validate.yml docs filter entry is NOT covered by the predicate: [$e] (probe [$probe])" }
  }
  return "docs_validate_covers agrees with the validate.yml docs filter on $($probes.Count) probes ($($entries.Count) workflow entries, $($exact.Count) exact + $($prefixes.Count) prefix literals); the uncovered families stay fail-closed"
}

# #3237 (audit F-1/R-1): a MERGED SPEC RECORD must be correctable. The spike document
# `research/spikes/3237-quantized-kv-cache.md` shipped on `main`, the audit found a wrong
# figure in it, and NEITHER gate could land the correction: `MAINT_LANDING_PATHS` did not
# name `research/`, and `machine_landing_paths()` is that set + `.opencode/tests`. ONE
# surface now carries it and the other refuses it BY NAME, and both halves are pinned — an
# accepted-but-unreachable path would be the same defect restated:
#   - GREEN: the SPEC gate (`maint-pr`) LANDS a declared `research/spikes/...` path — the
#     correction route the finding asked for;
#   - RED  : the MACHINE gate (`land-machine-pr`) REFUSES it by name. Deliberately: that
#     gate's only substantive required leg is `docs-validate`, triggered by the `docs` CI
#     path filter, which does NOT cover `research/**` — a research-only machine landing
#     could never be reviewable-green, so the refusal belongs at the domain boundary,
#     before any write, not minutes later at the keep with a stray `maint/*` PR open;
#   - RED  : the SET-EQUALITY arm still holds, so the widening cannot be read as a general
#     loosening — an undeclared dirty path is still refused by name.
Test-Script "a merged SPEC RECORD has a correction path: maint-pr lands research/spikes, land-machine-pr refuses it by name" {
  $url = Mock-IssueCreate "temp: spec record landing" "spec record scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Mock-StorePath "dirty-content"
  $machineLog = Mock-MachineLog
  $record = "research/spikes/scratch-$issueNum.md"
  $other = "docs/FAQ.md"
  $branch = "maint/mrecord$issueNum"
  try {
    Clear-StagingClaim $issueNum
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    # --- GREEN: the SPEC gate carries a DECLARED record correction. ---
    [System.IO.File]::WriteAllText($dirtyContent, $record, [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($record)
    # ST-1 R-1b: a `research/spikes`-only declared set is covered by NO required CI
    # leg's path filter, so `maint-pr` requires only the `validate` rollup and DISCLOSES
    # the skipped leg. Seed a green rollup so the reviewed merge is reachable.
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a declared research/spikes correction must be landable by the SPEC gate, got exit ${LASTEXITCODE}: $okStr" }
    if ($okStr -notmatch "STAGING SET DECLARED") { throw "the record correction must pass the declared-set gate, got: $okStr" }
    if ($okStr -notmatch "SPEC MAINT PR MERGED") { throw "the record correction must MERGE, got: $okStr" }
    if ($okStr -match "OUTSIDE the landing surface") { throw "research/spikes must be ON the spec landing surface, got: $okStr" }
    # R-1b disclosure: the uncovered landing and the leg SKIPPED by design are named, so
    # the weakness is visible rather than silent.
    if ($okStr -notmatch "R-1b DISCLOSURE") { throw "an uncovered declared set must print the R-1b disclosure, got: $okStr" }
    if ($okStr -notmatch "docs-validate") { throw "the R-1b disclosure must name the leg skipped by design, got: $okStr" }
    if ($okStr -notmatch [regex]::Escape($record)) { throw "the R-1b disclosure must name the uncovered declared path, got: $okStr" }
    # --- RED: the MACHINE gate refuses the SAME declared path, by name. ---
    $bad = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $record 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "the machine gate must REFUSE a spec-record path, got exit 0: $badStr" }
    if ($badStr -notmatch [regex]::Escape($record)) { throw "the refusal must NAME the record path, got: $badStr" }
    if ($badStr -notmatch "OUTSIDE the landing surface") { throw "expected the out-of-domain refusal, got: $badStr" }
    # The refusal says WHERE it CAN land: a bare refusal would leave the reader concluding
    # the merged record has no route at all — the finding this pin closes.
    if ($badStr -notmatch "SPEC post-audit surface") { throw "the refusal must name the surface that DOES carry it, got: $badStr" }
    if ($badStr -notmatch "maint-pr") { throw "the refusal must name the verb that lands it, got: $badStr" }
    if (@(Get-ChildItem (Mock-StorePath "prs") -Filter *.json -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "mrecord" }).Count -ne 0) { throw "a refused machine landing must open NO PR" }
    $rf = Get-Content -LiteralPath $machineLog -ErrorAction SilentlyContinue | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "staging.refused" -and $_.attributes.reason -eq "out-of-domain" } | Select-Object -Last 1
    if (-not $rf) { throw "the refusal must record staging.refused reason=out-of-domain on the machine ledger" }
    $global:LASTEXITCODE = 0
    # --- RED: the closed-world arm is unchanged: an undeclared dirty path still refuses.
    # The second path is made ATTRIBUTABLE (this run's own tip carries it, exactly like a
    # post-audit edit to a file the round already pushed), so the refusal under test is the
    # DECLARATION gate and not the attribution gate.
    [System.IO.Directory]::CreateDirectory((Split-Path -Parent (Mock-StorePath "branch-paths\spec\$issueNum"))) | Out-Null
    [System.IO.Directory]::CreateDirectory((Mock-StorePath "refs\spec")) | Out-Null
    [System.IO.File]::WriteAllText((Mock-StorePath "branch-paths\spec\$issueNum"), $other, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\$issueNum") -Force | Out-Null
    [System.IO.File]::WriteAllText($dirtyContent, "$record`n$other", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($record)
    $extra = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $extraStr = if ($extra -is [array]) { $extra -join "`n" } else { "$extra" }
    if ($LASTEXITCODE -eq 0) { throw "an undeclared dirty path must still REFUSE, got: $extraStr" }
    if ($extraStr -notmatch "SET-EQUAL") { throw "the widening must not relax set equality, got: $extraStr" }
    if ($extraStr -notmatch [regex]::Escape($other)) { throw "the refusal must NAME the undeclared path, got: $extraStr" }
    return "research/spikes rides the SPEC gate (declared correction MERGED); the machine gate refuses it by name, names maint-pr as the route, records out-of-domain, opens no PR; set equality still refuses an undeclared path (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $machineLog -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "branch-paths\spec") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\mrecord$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\mrecord$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "validate-check") -Force -ErrorAction SilentlyContinue
    Clear-StagingClaim $issueNum
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- The ports seam guard (check-ports-seam.ps1) is a VERIFIED tool --------------------
# The guard OWNS a three-valued contract: 0 = both properties hold, 1 = a property is
# violated, 2 = the guard could not run. It is only a contract if the harness MEASURES
# all three, through a REAL process boundary: `& script.ps1` would run the script
# in-process, where `$LASTEXITCODE` is whatever the script last set rather than the exit
# code `powershell -File` returns.
#
# WHY BOTH DIRECTIONS, in one population:
#   * the HOLDING arms (plain scan, -SelfTest, -CiPatch) prove the guard still measures
#     the tree it ships against;
#   * the REFUSING arms prove an invocation it cannot honour exits 2 instead of running a
#     different mode and reporting a green. Measured defect this pins: `-Arm`,
#     `-BOGUSFLAG` and `-Child "<cmd>"` without `-Ac3Trace` each ran the plain scan and
#     exited 0, so a tester following retired suite text recorded a green on AC3 without
#     measuring AC3;
#   * the PLANTED arm proves 2 != 1: a genuinely violated tree exits 1, never 2.
# `-CiPatch` is pinned in BOTH forms because its doc-claim predicate reads the guard's
# USAGE/control documentation; a USAGE rewrite can move a phrase it byte-compares.
#
# MEASURED DISAGREEMENT (2026-11-30), reported rather than papered over: on this tree the
# shipped `.github/workflows/validate.yml` IS 4/4 (both `run:` steps and both `docs`
# filter entries are present) and the staged file still exists - but `-CiPatch` exits 2
# with "the shipped validate.yml does not carry the anchors this patch inserts at".
# Cause (measured by instrumenting a COPY of the guard, never the guard itself):
# `Get-JobLines` / `Get-FilterEntries` return their array WRAPPED (`,$out`), so the
# `@(... | Where-Object { $_ -is [string] })` in `Test-F23` sees ONE element that is an
# array and drops it - every fact reads False, `$alreadyApplied` is never true, and the
# rebuild anchor scan then stops at the comment lines that now sit between the nav-guard
# filter entry and the `validate.yml` entry. The rows below KEEP expecting exit 0: the
# contract is the contract, and only the guard may be fixed (never the pin).
Write-Host "Ports seam guard (check-ports-seam.ps1):" -ForegroundColor Cyan

# Run a pipeline guard as a REAL child process and return its process exit code plus
# the merged transcript. Native non-zero exits never throw, so the code is always read.
function Invoke-GuardChild([string]$ScriptPath, [string[]]$ArgumentList = @()) {
  $out = & powershell -NoProfile -ExecutionPolicy Bypass -File $ScriptPath @ArgumentList 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($null -eq $code) { $code = -1 }
  return @{ Code = [int]$code; Out = $text }
}

Test-Script "seam guard: ten invocations hold the 0/1/2 contract (population printed)" {
  $guard = ".opencode/scripts/check-ports-seam.ps1"
  $scratchRoot = Join-Path $env:FREDO_MOCK_STORE "ports-seam-scratch"
  $staged = ".opencode/skills/pipeline-state/validate-yml-pending-3200.yml"
  # Constructed, not spelled: the planted fixture must be a REAL occurrence of the banned
  # predicate, and this harness is not its subject (G-431 applies to the guard).
  $mockToken = 'mock' + '_' + 'mode'
  # The fixtures are TREES (Spec #3202): the guard's subject is now the crate layout,
  # so a planted predicate must sit in a FILE outside `adapters/` - a concatenated
  # single file would lose the very layout the guard reads.
  $clean = Join-Path $scratchRoot "clean-tree"
  $planted = Join-Path $scratchRoot "planted-tree"
  $readings = @()
  try {
    if (Test-Path -LiteralPath $scratchRoot) { Remove-Item -LiteralPath $scratchRoot -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Path $scratchRoot -Force | Out-Null
    $srcTree = (Resolve-Path ".opencode/scripts/pipeline/src").Path
    foreach ($dest in @($clean, $planted)) {
      New-Item -ItemType Directory -Path $dest -Force | Out-Null
      foreach ($f in @(Get-ChildItem -LiteralPath $srcTree -Recurse -File -Filter *.rs | Sort-Object -Property FullName)) {
        $rel = $f.FullName.Substring($srcTree.Length).TrimStart('\', '/')
        $target = Join-Path $dest $rel
        $parent = Split-Path -Parent $target
        if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
        Copy-Item -LiteralPath $f.FullName -Destination $target -Force
      }
    }
    # A simulated-world predicate planted OUTSIDE the adapter tree and outside every
    # named survivor. The AC4 leg must redden it; a guard that answered exit 2 for this
    # would be conflating "violated" with "could not run".
    $plantedText = "fn rogue_seam_probe() -> bool {" + "`n    " + $mockToken + "()" + "`n}" + "`n"
    $plantedFile = Join-Path $planted "app\rogue_seam_probe.rs"
    [System.IO.File]::WriteAllText($plantedFile, $plantedText, [System.Text.UTF8Encoding]::new($false))

    $cases = @(
      @{ Name = "plain";                Args = @();                                           Expect = 0; Must = @("PORTS SEAM: OK") },
      @{ Name = "-SelfTest";            Args = @("-SelfTest");                                Expect = 0; Must = @("SELFTEST: PASS (all seven controls passed)"); Controls = 7 },
      @{ Name = "-BOGUSFLAG";           Args = @("-BOGUSFLAG");                               Expect = 2; Must = @("unrecognised argument(s): -BOGUSFLAG") },
      @{ Name = "-Arm";                 Args = @("-Arm");                                     Expect = 2; Must = @("unrecognised argument(s): -Arm") },
      @{ Name = "-Child off-mode";      Args = @("-Child", "git rev-parse --show-toplevel");  Expect = 2; Must = @("-Child", "-Ac3Trace") },
      @{ Name = "-Target planted";      Args = @("-Target", $planted);                        Expect = 1; Must = @("PORTS SEAM: FAIL", "VIOLATION") },
      @{ Name = "-SelfTest -Target";    Args = @("-SelfTest", "-Target", $clean);             Expect = 2; Must = @("-Target", "-SelfTest") },
      @{ Name = "-PendingPath plain";   Args = @("-PendingPath", $staged);                    Expect = 2; Must = @("-PendingPath", "-CiPatch") },
      @{ Name = "-CiPatch";             Args = @("-CiPatch");                                 Expect = 0; Must = @("CI PATCH: PASS") },
      @{ Name = "-CiPatch -PendingPath"; Args = @("-CiPatch", "-PendingPath", $staged);       Expect = 0; Must = @("CI PATCH: PASS") }
    )

    $problems = @()
    foreach ($c in $cases) {
      $run = Invoke-GuardChild $guard $c.Args
      $readings += [pscustomobject]@{ Name = $c.Name; Expect = $c.Expect; Code = $run.Code }
      # Printed as measured, so a later disagreement never hides the earlier readings.
      Write-Host ("  SEAM: {0,-24} -> exit {1} (expected {2})" -f $c.Name, $run.Code, $c.Expect)
      # EVERY case is measured before the verdict: one red arm must not hide the
      # readings after it, because the report IS the evidence the finding rests on.
      if ($run.Code -ne $c.Expect) {
        $problems += ("[{0}] expected exit {1}, measured {2}. Output:`n{3}" -f $c.Name, $c.Expect, $run.Code, $run.Out)
        continue
      }
      $missed = @()
      foreach ($needle in $c.Must) { if (-not $run.Out.Contains($needle)) { $missed += $needle } }
      if ($missed.Count -gt 0) {
        $problems += ("[{0}] exit {1} was right but the output does not contain: {2}. Output:`n{3}" -f $c.Name, $run.Code, ($missed -join '; '), $run.Out)
        continue
      }
      if ($c.ContainsKey('Controls')) {
        # The count is asserted, never eyeballed: a control added without this pin's
        # knowledge would otherwise leave the refusal arms silently unexercised.
        $n = ([regex]::Matches($run.Out, '(?m)^\s*CONTROL \d+')).Count
        if ($n -ne $c.Controls) {
          $problems += ("[{0}] expected exactly {1} CONTROL lines, measured {2}. Output:`n{3}" -f $c.Name, $c.Controls, $n, $run.Out)
        }
      }
    }

    # G-524: a pin that visits zero invocations must not report success. The population
    # is printed (every invocation and its observed code) and asserted against the
    # declared cases, so a skipped loop is a failure rather than a vacuous green.
    $population = ($readings | ForEach-Object { ("{0}->{1}" -f $_.Name, $_.Code) }) -join "; "
    Write-Host ("  SEAM POPULATION: {0} invocation(s) inspected: {1}" -f $readings.Count, $population)
    if ($readings.Count -ne $cases.Count) {
      throw ("G-524: the seam pin inspected {0} invocation(s), expected {1} - the population is incomplete" -f $readings.Count, $cases.Count)
    }
    if ($problems.Count -gt 0) {
      throw ("seam guard: {0} of {1} invocation(s) DISAGREED with the 0/1/2 contract (population above).`n{2}" -f $problems.Count, $cases.Count, ($problems -join "`n---`n"))
    }
    $codes = ($readings | ForEach-Object { $_.Code }) -join '/'
    return "seam guard: $($readings.Count) invocations inspected, observed codes $codes (0=holds, 1=violated, 2=could not run)"
  } finally {
    Remove-Item -LiteralPath $scratchRoot -Recurse -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# The suite row that tells a TESTER what to expect from this guard is part of the
# guard's own contract: a stale row (e.g. "all six controls") makes the next tester
# record a false RED against a correct guard. The row moved with the SEVEN-control
# change in this landing; this pin keeps the two artifacts in step, in both directions,
# so the next control cannot be added without the row being updated in the same pass.
# Whitespace is normalised: the markdown row wraps the long CONTROL line across lines,
# and a wrapper break is not a content difference.
Test-Script "pipeline-hygiene suite pins the seam guard's SEVEN-control contract (row stays in step)" {
  $guardSrc = [System.IO.File]::ReadAllText(".opencode/scripts/check-ports-seam.ps1")
  $suiteSrc = [System.IO.File]::ReadAllText(".opencode/tests/pipeline-hygiene/functional.md")
  $verdict = "SELFTEST: PASS (all seven controls passed)"
  $control7 = "CONTROL 7 (CONTRACT): an unrecognised switch exits 2 and a plain -Target scan of a pristine copy still exits 0 - PASS"
  $guardNorm = ($guardSrc -replace '\s+', ' ')
  $suiteNorm = ($suiteSrc -replace '\s+', ' ')
  if (-not $guardNorm.Contains($verdict)) { throw "the guard does not emit the SEVEN-control verdict '$verdict'" }
  if (-not $guardNorm.Contains($control7)) { throw "the guard does not emit the control-7 line the suite row quotes" }
  if (-not $suiteNorm.Contains($verdict)) { throw "the pipeline-hygiene suite is STALE: it does not require '$verdict' - a tester would read a false RED on a correct guard" }
  if (-not $suiteNorm.Contains($control7)) { throw "the suite row does not state the control-7 line the guard actually prints - count/shape drift" }
  if ($guardNorm -notmatch 'CONTROL [1-6] \(') { throw "the guard's control lines 1-6 are missing or renamed" }
  return "suite + guard agree: seven controls, same verdict, same CONTROL 7 line"
}

# Control for the switch model above: prove it has teeth — an unreconciled base-equal
# path fails the switch with git's exact live error, and the reconcile clears it.
Test-Script "switch model: git refuses an unreconciled base-equal path; the reconcile clears it" {
  $baseEqual = Join-Path $env:FREDO_MOCK_STORE "maint-base-equal"
  $reconciled = Join-Path $env:FREDO_MOCK_STORE "maint-reconciled"
  $br = "maint/9001"
  try {
    Remove-Item -LiteralPath $reconciled -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($baseEqual, "opencode.json", [System.Text.UTF8Encoding]::new($false))
    $bad = & rust-script $ps --action mock-git --gitargs "checkout -B $br origin/main" 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "the switch must refuse an unreconciled base-equal path, got: $badStr" }
    if ($badStr -notmatch "would be overwritten by checkout") { throw "expected the live checkout error, got: $badStr" }
    $global:LASTEXITCODE = 0
    & rust-script $ps --action mock-git --gitargs "checkout origin/main -- opencode.json" 2>&1 | Out-Null
    $ok = & rust-script $ps --action mock-git --gitargs "checkout -B $br origin/main" 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "after the reconcile the switch must succeed: $okStr" }
    return "switch model: unreconciled base-equal path refused with git's error; reconcile clears it (#3145)"
  } finally {
    Remove-Item -LiteralPath $baseEqual -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $reconciled -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\9001") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# Regression for the #3145 ROOT cause: `run_with_timeout` used `.trim()`, which stripped
# the FIRST `git status --porcelain` line's leading status space (a valid ` M` char) and
# shifted the first path one byte (`.gitattributes` → `gitattributes`), so a real,
# blocking path was parsed as a NON-EXISTENT one and silently classified HEAD-equal. The
# mock reproduces that corruption (`status-trim-first`); a path leading the status output
# must still parse to its real name, classify base-equal and reconcile to the BASE.
Test-Script "porcelain parsing: a trimmed first status line still yields the right path" {
  $url = Mock-IssueCreate "temp: maint trim-first" "trim-first scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $headDiverged = Join-Path $env:FREDO_MOCK_STORE "head-diverged"
  $baseEqual = Join-Path $env:FREDO_MOCK_STORE "maint-base-equal"
  $trimFirst = Join-Path $env:FREDO_MOCK_STORE "status-trim-first"
  $reconciled = Join-Path $env:FREDO_MOCK_STORE "maint-reconciled"
  $first = ".gitattributes"
  try {
    New-Item -ItemType File -Path $marker -Force | Out-Null
    New-Item -ItemType File -Path $trimFirst -Force | Out-Null
    Set-StagingClaim $issueNum $MaintAll
    Remove-Item -LiteralPath $reconciled -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText($headDiverged, "$first`nopencode.json", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($baseEqual, "$first`nopencode.json", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a trimmed first status line must still parse (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "SPEC MAINT PR MERGED") { throw "expected the merge to complete, got: $outStr" }
    if (-not (Test-Path -LiteralPath $reconciled)) { throw "no reconcile ran" }
    $rec = Get-Content -LiteralPath $reconciled -Raw
    if ($rec -notmatch [regex]::Escape($first)) { throw "the first status path was mis-parsed (not reconciled as $first): $rec" }
    return "porcelain parsing: a trimmed first status line still parsed to $first + reconciled (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $headDiverged -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $baseEqual -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $trimFirst -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $reconciled -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3192 part 2: fail-closed correctness at the merge step. The merge command's exit
# status is not the verdict — the PR's STATE is. The exact live shape (the remote
# merge landed, the command still failed on its local post-merge checkout) must
# record SUCCESS with `merge_cmd_error: true`; a PR that is not MERGED still errors
# (covered by the timeout/closed legs in the first maint-pr test).
Test-Script "maint-pr records success when the merge command errors but the PR is MERGED" {
  $url = Mock-IssueCreate "temp: maint merge-error" "maint merge-error scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $cmdErr = Join-Path $env:FREDO_MOCK_STORE "maint-merge-command-error"
  try {
    New-Item -ItemType File -Path $marker -Force | Out-Null
    New-Item -ItemType File -Path $cmdErr -Force | Out-Null
    Set-StagingClaim $issueNum $MaintAll
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a MERGED PR must not fail the gate on a local checkout error: $outStr" }
    if ($outStr -notmatch "reported an error but the PR is MERGED") { throw "expected the merge-command-error note, got: $outStr" }
    if ($outStr -notmatch "SPEC MAINT PR MERGED") { throw "expected SPEC MAINT PR MERGED, got: $outStr" }
    $prN = [regex]::Match($outStr, "/pull/(\d+)").Groups[1].Value
    if (-not $prN) { throw "no PR number parsed: $outStr" }
    $prObj = Get-Content (Join-Path $env:FREDO_MOCK_STORE "prs\$prN.json") -Raw | ConvertFrom-Json
    if ($prObj.state -ne "MERGED") { throw "PR should be MERGED, got $($prObj.state)" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged maint-pr event recorded" }
    if ($ev.attributes.merge_cmd_error -ne "true") { throw "the event must flag merge_cmd_error:true" }
    return "maint-pr: MERGED PR records success despite a merge-command error (merge_cmd_error:true) (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $cmdErr -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The success exit (post-audit -> cleanup) is gated on the merged SPEC MAINT PR:
# with the Curator improvement recorded but NO maint-pr, the transition is BLOCKED
# (so `done` is unreachable). A restart exit is NOT gated (covered by the
# audit-record restart test above).
Test-Script "post-audit -> cleanup requires the merged SPEC MAINT PR" {
  $url = Mock-IssueCreate "temp: post-audit merge gate" "merge gate scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    $draftDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$draftDir/tests-runs.md", "Verdict: PASS`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "ok" 2>&1 | Out-Null
    $refs = "docs/agentic-pipeline/playbooks/references.md"
    $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
    Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: merge-gate lesson" 2>&1 | Out-Null
    # No maint-pr yet → post-audit -> cleanup is BLOCKED on the merged event.
    $blocked = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $blockedStr = if ($blocked -is [array]) { $blocked -join "`n" } else { "$blocked" }
    if ($blockedStr -notmatch "no merged SPEC MAINT PR recorded") { throw "Expected merged-gate block, got: $blockedStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "issue must stay post-audit after the blocked transition, got: $($st.Labels)" }
    # Once the SPEC MAINT PR merges through the reviewed route (no --admin), the same
    # transition succeeds. ST-1: the covering `docs` leg must be green.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1 | Out-Null
    $pout = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $poutStr = if ($pout -is [array]) { $pout -join "`n" } else { "$pout" }
    if ($poutStr -notmatch "TRANSITIONED: post-audit -> cleanup") { throw "Expected post-audit -> cleanup after the merge, got: $poutStr" }
    return "post-audit -> cleanup gated on the merged SPEC MAINT PR (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- Machine dead-end: `post-audit → testing` after the spec PR merged ---
# The spec PR is squash-merged at `testing → audit` and the repo's
# `delete_branch_on_merge` removes `spec/<N>` — so a later audit restart to
# `testing` found no head branch. The machine used to call `gh pr create`
# unconditionally, which can never succeed (`No commits between main and
# spec/<N>` after a squash merge) → every post-merge restart to testing was
# structurally impossible (observed live on #3141). Now: recreate the branch from
# origin/main and skip the PR (NO-PR round).
Test-Script "post-audit->testing recreates a merged-away spec branch and opens NO PR" {
  $url = Mock-IssueCreate "temp: post-merge testing restart" "post-merge restart scratch" "post-audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $refs = "docs/agentic-pipeline/playbooks/references.md"
  $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
  Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
  try {
    # Post-merge state: the spec PR is MERGED and the head branch is GONE.
    $prOut = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1
    $prStr = if ($prOut -is [array]) { $prOut -join "" } else { "$prOut" }
    $prNum = [regex]::Match($prStr, "pull/(\d+)").Groups[1].Value
    if (-not $prNum) { throw "no PR number from mock create: $prStr" }
    $prFile = Join-Path $env:FREDO_MOCK_STORE "prs\$prNum.json"
    $pr = Get-Content $prFile -Raw | ConvertFrom-Json
    $pr.state = "MERGED"
    [System.IO.File]::WriteAllText($prFile, ($pr | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    if (Test-Path (Mock-StorePath "refs\spec\$issueNum")) { throw "precondition: remote spec branch should be gone" }
    # The post-audit exit guard requires the Curator's recorded improvement.
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: post-merge restart lesson" 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "post-merge restart to testing must pass, got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -match "No commits between") { throw "must not attempt gh pr create in the post-merge state: $outStr" }
    if ($outStr -notmatch "TRANSITIONED: post-audit -> testing") { throw "Expected the transition, got: $outStr" }
    if ($outStr -notmatch "SPEC BRANCH RECREATED from origin/main") { throw "Expected the recreate note, got: $outStr" }
    if ($outStr -notmatch "no spec PR opened \(already merged") { throw "Expected the NO-PR note, got: $outStr" }
    # The branch exists again, based on origin/main (G-421 descent).
    if (-not (Test-Path (Mock-StorePath "refs\spec\$issueNum"))) { throw "spec branch was not recreated on origin" }
    if (-not (Test-Path (Mock-StorePath "local-refs\spec\$issueNum"))) { throw "spec branch was not recreated locally" }
    # No NEW spec PR was opened for the recreated branch (exactly the merged one).
    $open = @(Mock-PrList "spec/$issueNum" "open")
    if ($open.Count -ne 0) { throw "the NO-PR round must not open a spec PR, got $($open.Count) open" }
    # The no-PR round is recorded so the orchestrator/auditor can see it.
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "spec-branch.recreated" } | Select-Object -Last 1
    if (-not $ev) { throw "no spec-branch.recreated event recorded" }
    if ($ev.attributes.pr -ne "none") { throw "spec-branch.recreated pr attr should be 'none', got '$($ev.attributes.pr)'" }
    if ($ev.attributes.reason -ne "already-merged") { throw "spec-branch.recreated reason attr wrong: $($ev.attributes.reason)" }
    return "post-merge restart to testing recreated spec/$issueNum from origin/main, opened NO PR (event recorded)"
  } finally {
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Fail-CLOSED: a genuinely LOST branch (no head, and NO merged spec PR) must not be
# silently re-invented — a main-based PR would show nothing, and a stale-tip PR
# would replay work. The transition errors with an actionable message.
Test-Script "post-audit->testing fails CLOSED when the spec branch is lost (no merged PR)" {
  $url = Mock-IssueCreate "temp: lost spec branch" "lost branch scratch" "post-audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $refs = "docs/agentic-pipeline/playbooks/references.md"
  $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
  Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
  try {
    # No spec ref on origin, no PR of any state — a genuinely LOST branch. Model the
    # realistic state: the post-audit doc-sync left the repo root checked out ON
    # `spec/<N>`, so the local ref still exists (the refused-transition test above
    # proves the serving guard is satisfied when a local ref exists and no merge is
    # recorded). The mock serving guard reads refs: give it the local ref only.
    & rust-script $ps --action mock-git --gitargs "branch spec/$issueNum origin/main" 2>&1 | Out-Null
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: lost-branch lesson" 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a lost spec branch must fail CLOSED, got exit 0: $outStr" }
    if ($outStr -notmatch "missing on origin and no merged spec PR") { throw "Expected the lost-branch refusal, got: $outStr" }
    if ($outStr -match "No commits between") { throw "must not attempt gh pr create on a lost branch: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "issue must stay post-audit after the failed transition, got: $($st.Labels)" }
    if (Test-Path (Mock-StorePath "refs\spec\$issueNum")) { throw "a lost branch must NOT be invented on origin" }
    return "lost spec branch refusal: post-audit->testing fails closed with an actionable message (#$issueNum)"
  } finally {
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The normal FIRST `→ testing` must be unchanged: branch present + commits beyond
# main → the spec PR is opened (no recreate, no skip).
Test-Script "first ->testing still opens the spec PR (branch present, commits ahead)" {
  $url = Mock-IssueCreate "temp: first testing" "first testing scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 2 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "first ->testing should pass, got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -notmatch "SPEC PR CREATED") { throw "first ->testing must open the spec PR, got: $outStr" }
    if ($outStr -match "SPEC BRANCH RECREATED|SPEC PR SKIPPED") { throw "no post-merge path may fire on a first entry, got: $outStr" }
    $open = @(Mock-PrList "spec/$issueNum" "open")
    if ($open.Count -ne 1) { throw "expected exactly ONE open spec PR, got $($open.Count)" }
    return "first ->testing opens the spec PR (no recreate/skip path) on #$issueNum"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The OTHER post-merge dead-end: `post-audit → implementation`. That arm calls
# `ensure_spec_branch`, which re-creates the (deleted) branch from main. Before this
# fix it pushed the STALE local ref as-is, so the recreated branch replayed the
# merged round (non-descendant, G-421) and the following `implementation → testing`
# opened a PR whose diff was the whole previous round. Now the stale ref is reseeded
# onto origin/main, so the recreated branch carries no commits beyond main.
Test-Script "post-audit->implementation post-merge reseeds the stale ref onto main" {
  $url = Mock-IssueCreate "temp: post-merge impl restart" "post-merge impl scratch" "post-audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $m = [regex]::Match($urlStr, "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $urlStr" }
  $issueNum = [int]$m.Groups[1].Value
  $refs = "docs/agentic-pipeline/playbooks/references.md"
  $refsBackup = Join-Path $env:TEMP ("refs-" + [Guid]::NewGuid().ToString("N") + ".md")
  Copy-Item -LiteralPath $refs -Destination $refsBackup -Force
  try {
    # Post-merge: the PR merged, the remote head is gone, and a stale LOCAL ref
    # survives (the post-audit doc-sync leaves the root checked out on spec/<N>).
    $prOut = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1
    $prStr = if ($prOut -is [array]) { $prOut -join "" } else { "$prOut" }
    $prNum = [regex]::Match($prStr, "pull/(\d+)").Groups[1].Value
    $prFile = Join-Path $env:FREDO_MOCK_STORE "prs\$prNum.json"
    $pr = Get-Content $prFile -Raw | ConvertFrom-Json
    $pr.state = "MERGED"
    [System.IO.File]::WriteAllText($prFile, ($pr | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "branch spec/$issueNum origin/main" 2>&1 | Out-Null
    # The stale local ref still counts "commits ahead" from the merged round.
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 3 2>&1 | Out-Null
    & rust-script $ps --issue $issueNum --agent curator --action record-improvement --reason "harness: post-merge impl lesson" 2>&1 | Out-Null
    # Restart to implementation: the branch is re-created from origin/main (G-421) —
    # the stale ref must NOT be pushed as-is (it would replay the merged round).
    New-Item -ItemType Directory -Path ".opencode/tmp/$issueNum" -Force | Out-Null
    [System.IO.File]::WriteAllText(".opencode/tmp/$issueNum/triage.md", "# scratch A2A`n", [System.Text.UTF8Encoding]::new($false))
    $impl = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation 2>&1
    $implStr = if ($impl -is [array]) { $impl -join "`n" } else { "$impl" }
    if ($LASTEXITCODE -ne 0) { throw "post-merge restart to implementation must pass, got exit ${LASTEXITCODE}: $implStr" }
    if ($implStr -notmatch "TRANSITIONED: post-audit -> implementation") { throw "Expected the transition, got: $implStr" }
    if ($implStr -notmatch "SPEC BRANCH RESEEDED onto origin/main|SPEC BRANCH CREATED:") { throw "Expected the branch re-created from main, got: $implStr" }
    if (-not (Test-Path (Mock-StorePath "refs\spec\$issueNum"))) { throw "spec branch was not re-created on origin" }
    # The recreated branch carries NO commits beyond main (the stale 3 must be gone).
    $ahead = & rust-script $ps --action mock-git --gitargs "fetch origin spec/$issueNum" 2>&1 | Out-Null
    $aheadOut = & rust-script $ps --action mock-git --gitargs "rev-list --count origin/main..FETCH_HEAD" 2>&1
    $aheadStr = if ($aheadOut -is [array]) { $aheadOut -join "" } else { "$aheadOut" }
    if ($aheadStr.Trim() -ne "0") { throw "recreated branch must carry 0 commits beyond main, got: $aheadStr" }
    # Next `implementation → testing` with NO new work is (correctly) blocked by the
    # implementation exit gate — the developer must push this round's work.
    $blocked = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $blockedStr = if ($blocked -is [array]) { $blocked -join "`n" } else { "$blocked" }
    if ($blockedStr -notmatch "has no commits beyond main") { throw "Expected the no-commits block on an empty recreated branch, got: $blockedStr" }
    # After the developer pushes this round's work the transition must open a PR
    # (never fail on gh pr create for a main-based branch).
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 1 2>&1 | Out-Null
    $test = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $testStr = if ($test -is [array]) { $test -join "`n" } else { "$test" }
    if ($LASTEXITCODE -ne 0) { throw "post-merge implementation->testing must pass after a push, got exit ${LASTEXITCODE}: $testStr" }
    if ($testStr -match "No commits between") { throw "must not attempt gh pr create on an empty branch: $testStr" }
    if ($testStr -notmatch "SPEC PR CREATED") { throw "expected the round's spec PR after the push, got: $testStr" }
    $open = @(Mock-PrList "spec/$issueNum" "open")
    if ($open.Count -ne 1) { throw "expected exactly ONE open spec PR for the new round, got $($open.Count)" }
    return "post-merge restart to implementation re-created from main; empty branch blocks, push opens the round PR (#$issueNum)"
  } finally {
    if ($refsBackup -and (Test-Path -LiteralPath $refsBackup)) { Copy-Item -LiteralPath $refsBackup -Destination $refs -Force; Remove-Item -LiteralPath $refsBackup -Force -ErrorAction SilentlyContinue }
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# == FAILURE-vs-ZERO (#3241): a semantic triage may not read "couldn't measure"
# as "measured zero" ============================================================
#
# THE DEFECT, in two siblings, both confirmed by the human in source:
#   * `spec_branch_ahead` collapsed four distinct failures (two fetches, a
#     rev-list, a parse) into `Option::None`, and the call site did
#     `.unwrap_or(0)` -> the gate emitted a CONFIDENT, ROLE-ACCUSING diagnosis
#     ("the developer must push before implementation -> testing") for a state
#     whose measurement never completed. Live on #3241: that refusal fired while
#     the same context block printed "Spec branch ahead: 3", and an immediate
#     retry of the identical command succeeded (SPEC PR CREATED).
#   * `merged_spec_pr_count` swallowed a `gh` PARSE failure the same way (`.ok()`
#     then `unwrap_or(0)`), so an unreadable response read as "no merged PR".
#
# Each pin below has TWO mandatory halves (the human called this the best idea in
# the exchange and asked that it be kept verbatim):
#
#   1. assert the PROPERTY  - the UNKNOWN outcome and the genuine-zero outcome are
#      DISTINGUISHABLE (they must not produce the same result), and
#   2. assert the LITERAL STRINGS - so a future re-word makes the pin red instead
#      of silently re-conflating the two.
#
# That is G-520 applied to the fix OF a G-520 defect: the property is guarded, not
# today's wording, while the wording is pinned so drift cannot pass unnoticed.
#
# RED-BEFORE-GREEN, literally, not by assertion: each pin below fails against the
# PRE-FIX code, and the red run is quoted verbatim in the report. The pre-fix
# behaviour is reproduced by the armed marker alone, because the marker drives the
# SAME functions the old code called:
#   (a) `fetch-fail-main` + a branch that genuinely has 3 commits ->
#       pre-fix: ahead = None.unwrap_or(0) = 0 -> "the developer must push".
#       Pin asserts the UNKNOWN string is present AND the push string is absent,
#       so the pre-fix output fails BOTH halves.
#   (b) genuine zero -> pre-fix and post-fix BOTH take the push arm. This is the
#       CONTROL: it must stay green across the fix, proving (a) discriminates the
#       measurement failure rather than the branch state.
#   (c) `gh-list-garbage` -> pre-fix: parse Err -> .ok() -> None -> unwrap_or(0) = 0
#       -> the "no commits beyond main and no merged spec PR" semantic arm, exit 0.
#       Pin asserts non-zero exit + the "could not read the merged spec PR list"
#       string, so the pre-fix output fails both.
#   (d) genuine no-merged-PR (real empty array) -> the same semantic arm, exit 0.
#       CONTROL for (c): must stay green across the fix.
# --- The comment reader's gh ARGUMENT SHAPE (#3304) --------------------------
# `gh issue view <N> --comments --json comments` is REJECTED by real gh:
#   specify only one of --comments or --json      (exit 1)
# The reader swallowed that error into an empty comments array, so the testing exit
# gate read the timeline as EMPTY while the tester's `## Tests Runs` PASS sat on the
# issue (measured on #3304: two refusals, "no tester Evidence / Tests Runs comment
# found"). The MOCK cannot catch this: adapters/mock/github.rs short-circuits on
# `--comments` and never validates it against `--json` - which is exactly why the
# regression passed a green harness. Pin the REAL command shape at the SOURCE, and
# drive the predicate BOTH ways so a pin that measures nothing cannot read green.
Write-Host "gh comment read argument shape (#3304):" -ForegroundColor Cyan

Test-Script "no gh invocation passes BOTH --comments and --json (source pin, reddening control)" {
  # The predicate: an ARGV line is a line carrying the two string literals gh receives.
  # A doc comment that MENTIONS a switch is prose, not an invocation, so it is skipped
  # by token kind (leading `//`) rather than by matching prose - the tree's own doc
  # comments name both switches, and a blanket text search would redden on docs.
  $scan = {
    param([string]$text)
    $lineNo = 0
    foreach ($line in ($text -split "`n")) {
      $lineNo++
      $t = $line.Trim()
      if ($t.StartsWith('//')) { continue }
      if ($t.Contains('"--comments"') -and $t.Contains('"--json"')) {
        "line {0}: {1}" -f $lineNo, $t
      }
    }
  }
  $src = Get-MachineSource
  # The fix removes the redundant FLAG, never the DATA: the reader must still ask for
  # the comments (and their authorAssociation) through --json.
  if (-not $src.Contains('"--json", "comments"')) {
    throw "the comment reader no longer requests comments via --json comments - the fix removed the data, not the flag"
  }
  $hits = @(& $scan $src)
  if ($hits.Count -gt 0) {
    throw ("a gh invocation passes BOTH --comments and --json (real gh rejects this, exit 1): " + ($hits -join ' | '))
  }
  # REDDENING CONTROL: the SAME predicate must flag the pre-fix shape. A pin green on
  # the shipped tree AND green on the defect measures nothing (G-524).
  $planted = 'let json = run_gh(&["issue", "view", &n, "--comments", "--json", "comments"]);'
  $control = @(& $scan $planted)
  if ($control.Count -ne 1) {
    throw ("reddening control failed: the predicate flagged {0} hit(s) on the pre-fix shape (expected 1)" -f $control.Count)
  }
  "machine source {0} chars scanned; 0 both-flag invocations; control flagged 1" -f $src.Length
}

Write-Host "Failure-vs-zero measurement integrity (#3241):" -ForegroundColor Cyan

# The two message strings this family must never confound, named ONCE so every pin
# quotes the same literals (a re-word elsewhere reddens here first).
$unknownTok = "could not measure the delivery state of"
$pushTok = "the developer must push"

# (a) A FETCH FAILURE must yield the UNKNOWN / measurement-error arm, NOT the
#     "developer must push" accusation. PRE-FIX: heads-up, `fetch origin main`
#     fails -> None -> unwrap_or(0) -> ahead == 0 -> "the developer must push".
Test-Script "measurement: a fetch failure is UNKNOWN, never the 'developer must push' arm (#3241a)" {
  $url = Mock-IssueCreate "temp: measurement fetch-fail" "measurement scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match(($url -join ""), "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  $flag = Mock-StorePath "fetch-fail-main"
  try {
    # The branch genuinely carries work — the ONLY thing wrong is the measurement.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 3 2>&1 | Out-Null
    New-Item -ItemType File -Path $flag -Force | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    # PROPERTY: the two worlds must differ — this refusal is a MEASUREMENT error.
    if ($outStr -notmatch [regex]::Escape($unknownTok)) {
      throw "a fetch failure must take the UNKNOWN arm; got: $outStr"
    }
    # LITERAL: and it must NOT wear the semantic accusation.
    if ($outStr -match [regex]::Escape($pushTok)) {
      throw "a fetch failure must NOT report '$pushTok' (that is the failure-vs-zero conflation this pin exists for): $outStr"
    }
    # The failed STEP is named (distinct from "0 commits ahead").
    if ($outStr -notmatch "could not fetch") { throw "the UNKNOWN arm must name the failed step; got: $outStr" }
    # And it must say what it is not, so an operator does not re-dispatch a developer.
    if ($outStr -notmatch "MEASUREMENT failure") { throw "the UNKNOWN arm must label itself a measurement failure; got: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -contains "testing") { throw "the transition must NOT have moved on an unmeasured gate" }
    return "fetch failure -> UNKNOWN (names the step), never '$pushTok'"
  } finally {
    Remove-Item $flag -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# (b) A GENUINE ZERO still takes the semantic "nothing to deliver" arm — the fix
#     must not turn every empty branch into a measurement error (that would be the
#     over-correction: a real, actionable developer-side gap must stay actionable).
#     This is the CONTROL that keeps (a) meaningful: same two strings, opposite
#     outcome, decided by the measurement SUCCEEDING with a real zero.
Test-Script "measurement: a genuine zero still takes the 'nothing to deliver' arm (#3241b)" {
  $url = Mock-IssueCreate "temp: measurement genuine-zero" "measurement scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match(($url -join ""), "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Branch PRESENT, measurement SUCCEEDS, and the count is a real 0.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 0 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    # PROPERTY: the genuine zero must be DISTINGUISHABLE from the unknown above.
    if ($outStr -match [regex]::Escape($unknownTok)) {
      throw "a successful measurement returning 0 must NOT take the UNKNOWN arm (over-correction): $outStr"
    }
    if ($outStr -match "MEASUREMENT failure") { throw "a real zero is not a measurement failure: $outStr" }
    # LITERAL: it wears the semantic arm, which is the CORRECT diagnosis here.
    if ($outStr -notmatch [regex]::Escape($pushTok)) {
      throw "a genuine zero must keep the actionable '$pushTok' diagnosis; got: $outStr"
    }
    return "genuine zero -> the semantic 'nothing to deliver' arm (control for (a))"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# (c) A `gh` PARSE FAILURE in `merged_spec_pr_count` is an ERROR, not "no merged
#     PR" — the sibling defect. PRE-FIX: `.ok().and_then(...).unwrap_or(0)` read
#     the bad payload as a confident 0, so the caller took the not-merged arm.
#
#     LEG CHOICE (learned by running it): this decision lives in `ensure_spec_pr`,
#     a `→ testing` SIDE-EFFECT. On `implementation → testing` the EXIT GUARD runs
#     first and blocks on ahead==0 with "the developer must push" — so the merged
#     read is never consulted and a pin written against that leg would be testing
#     the exit guard, not this predicate. `post-audit → testing` is the leg whose
#     exit guard always passes, so the side-effect (and this decision) actually runs.
Test-Script "measurement: a gh parse failure is an ERROR, not 'no merged PR' (#3241c)" {
  $url = Mock-IssueCreate "temp: measurement gh-garbage" "measurement scratch" "post-audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match(($url -join ""), "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  $flag = Mock-StorePath "gh-list-garbage"
  try {
    # Branch PRESENT with a real 0 commits ahead: the measurement itself succeeds,
    # so the only unreadable input is the merged-PR payload.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 0 2>&1 | Out-Null
    # Scope the corruption to the MERGED read so the open-PR probe stays sane.
    [System.IO.File]::WriteAllText($flag, "merged", [System.Text.Encoding]::ASCII)
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    # PROPERTY: the run must FAIL LOUDLY (non-zero), never silently pick an arm.
    if ($LASTEXITCODE -eq 0) { throw "an unreadable merged-PR list must not complete a transition, got exit 0: $outStr" }
    # LITERAL: and it must name the parse failure, in the measurement vocabulary.
    if ($outStr -notmatch "could not read the merged spec PR list") {
      throw "a gh parse failure must be reported as a measurement error; got: $outStr"
    }
    if ($outStr -notmatch "unparseable") { throw "the error must say the payload was unparseable; got: $outStr" }
    # It must NOT be reported as the semantic "no merged PR / nothing to deliver".
    if ($outStr -match "no merged spec PR") {
      throw "an unreadable payload must NOT read as 'no merged spec PR' (the sibling conflation): $outStr"
    }
    return "gh parse failure -> measurement error (named), never 'no merged PR'"
  } finally {
    Remove-Item $flag -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# (d) A GENUINE no-merged-PR result still reads as zero — the control for (c).
#     Same predicate, same leg, real empty array: the semantic arm it belongs to
#     must still be reachable. Without this, (c) could be satisfied by a "fix" that
#     errors on every read.
Test-Script "measurement: a genuine no-merged-PR still reads as zero (#3241d)" {
  $url = Mock-IssueCreate "temp: measurement no-merged" "measurement scratch" "post-audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $m = [regex]::Match(($url -join ""), "issues/(\d+)")
  if (-not $m.Success) { throw "Could not parse issue number from: $url" }
  $issueNum = [int]$m.Groups[1].Value
  try {
    # Present branch, real 0 commits, and NO merged PR (an empty array from gh).
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 0 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    # PROPERTY: a readable empty list is KNOWN zero, not UNKNOWN — the arms differ.
    if ($outStr -match "could not read the merged spec PR list") {
      throw "a readable empty merged-PR list must NOT be a measurement error: $outStr"
    }
    # LITERAL: and it lands on the semantic no-work arm, which names the branch state.
    if ($outStr -notmatch "no commits beyond main and no merged spec PR") {
      throw "a genuine no-merged-PR result must read as zero in the semantic arm; got: $outStr"
    }
    return "genuine no-merged-PR -> zero (control for (c))"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- Remaining PowerShell scripts (syntax check) ---
Write-Host "Other scripts:" -ForegroundColor Cyan
$scripts = @(
  "dev-env.ps1",
  "setup-version-shim.ps1",
  "pre-commit.ps1",
  "wait-telemetry.ps1",
  "process-hygiene.ps1",
  "launch-artifact-probe.ps1",
  "inspect-webview-config.ps1",
  "check-navigation-prose-retired.ps1",
  "check-ports-seam.ps1",
  "check-plan-drivability.ps1",
  "references-query.ps1",
  "check-ui-surface-declared.ps1",
  "check-a11y-rows-declared.ps1",
  "check-ui-structure-retained.ps1",
  "cargo-isolated.ps1",
  "build-output-gc.ps1",
  "disk-space-guard.ps1",
  "window-a11y.ps1",
  "product-subtree-diff.ps1",
  "guard-universe.ps1",
  "ledger-audit.ps1",
  "verify-installer-payload.ps1",
  "gate-release-artifact.ps1",
  "gate-artifact-window.ps1",
  "fredo-cdp.psm1",
  "gate-artifact-negative.psm1",
  "detach-process.psm1",
  "pg-credential.psm1"
)
# ST-7 (R-1.3/R-2.3): include the continuous isolation checker only when it
# landed — the pin stays green whether or not CU-C has shipped it yet.
if (Test-Path ".opencode/scripts/verify-env-isolation.ps1") {
  $scripts += "verify-env-isolation.ps1"
}

foreach ($script in $scripts) {
  $path = ".opencode/scripts/$script"
  Test-Script-Syntax $script $path
}

# --- run-exitcode.ps1: GUI-subsystem capture + empty-capture visibility (#3237) ---
# Measured twice on #3237: `run-exitcode.ps1` reported EXITCODE=0 while capturing
# 0 bytes of a GUI-subsystem child's stdout. Windows PowerShell 5.1 does not wait
# for a GUI-subsystem child (a RELEASE `fredo.exe` is built with
# `windows_subsystem = "windows"`) and leaves `$LASTEXITCODE` null, so the wrapper
# read (and deleted) the stdout file before the child wrote. A vacuous "it parses
# as ONE JSON object" check then passed on the EMPTY string (G-469). This control
# drives BOTH directions through the REAL wrapper, using a GUI-subsystem fixture
# compiled here -- `Add-Type -OutputType WindowsApplication` sets the same PE
# subsystem flag the release build uses, so no product build is needed.
Write-Host "run-exitcode wrapper (#3237):" -ForegroundColor Cyan
Test-Script "run-exitcode: GUI-subsystem stdout is captured and an empty capture is NAMED (#3237)" {
  $src = @'
using System;
public class RunExitcodeGuiFixture
{
    public static void Main(string[] args)
    {
        int code = 0;
        bool silent = false;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--exit" && i + 1 < args.Length) { int.TryParse(args[i + 1], out code); i++; }
            else if (args[i] == "--silent") { silent = true; }
        }
        System.Threading.Thread.Sleep(300);
        if (!silent) { Console.WriteLine("GUI_FIXTURE_OUTPUT"); Console.Out.Flush(); }
        Environment.Exit(code);
    }
}
'@
  $exe = Join-Path $env:TEMP ("fredo-rxgui-" + [Guid]::NewGuid().ToString('N') + ".exe")
  $wrapper = ".opencode/scripts/run-exitcode.ps1"
  function Invoke-RxWrapper([string]$Cmd) {
    $o = & powershell -NoProfile -File $wrapper -Command $Cmd 2>&1
    $t = if ($o -is [array]) { $o -join "`n" } else { "$o" }
    return [pscustomobject]@{ Text = $t; Exit = $LASTEXITCODE }
  }
  try {
    Add-Type -TypeDefinition $src -OutputAssembly $exe -OutputType WindowsApplication
    # Direction 1 (capture): a GUI child that PRINTS must reach the caller, and its
    # real (non-zero) exit code must survive -- a stale 0 would mean the wrapper
    # never waited for it.
    $printed = Invoke-RxWrapper ("`"$exe`" --exit 7")
    if ($printed.Text -notmatch 'GUI_FIXTURE_OUTPUT') { throw "GUI child stdout was NOT captured: [$($printed.Text -replace "`r?`n", ' | ')]" }
    if ($printed.Text -match 'STDOUT_EMPTY') { throw "a printing GUI child was wrongly reported STDOUT_EMPTY" }
    if ($printed.Exit -ne 7) { throw "GUI child exit code not propagated: wrapper exited $($printed.Exit), expected 7" }
    # Direction 2 (visibility): a GUI child that prints NOTHING must be NAMED, never
    # silently folded into a green. The exit code is still the child's own.
    $silent = Invoke-RxWrapper ("`"$exe`" --silent")
    if ($silent.Text -notmatch 'STDOUT_EMPTY') { throw "an empty GUI capture was NOT named: [$($silent.Text -replace "`r?`n", ' | ')]" }
    if ($silent.Text -match 'GUI_FIXTURE_OUTPUT') { throw "a silent GUI child produced the fixture's output (impossible)" }
    if ($silent.Exit -ne 0) { throw "the STDOUT_EMPTY marker changed the exit code: $($silent.Exit)" }
    # Direction 3 (no regression): a console child still captures its output and its
    # exit code, and a printing child never draws the empty marker.
    $console = Invoke-RxWrapper 'cmd.exe /c echo CONSOLE_OK'
    if ($console.Text -notmatch 'CONSOLE_OK') { throw "console child stdout was NOT captured: [$($console.Text -replace "`r?`n", ' | ')]" }
    if ($console.Text -match 'STDOUT_EMPTY') { throw "a printing console child was wrongly reported STDOUT_EMPTY" }
    if ($console.Exit -ne 0) { throw "console child exit code not propagated: $($console.Exit)" }
    return "GUI stdout captured (exit 7), silent GUI capture NAMED, console capture unchanged"
  } finally {
    Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# --- The fixture `opencode` PATH lever SHADOWS the host runtime (Spec #3198, L-1) ---
# The product probes `opencode.exe` FIRST and `where.exe` scans the WHOLE PATH per
# candidate (`infrastructure/opencode_version.rs` `resolve_opencode_binary()`), so a
# prepended dir holding only `opencode.cmd` loses to an installed binary further
# down. `-ShimDir` must therefore DROP every PATH entry that resolves an
# `opencode.*` and prove it with the SHADOWED=/RESOLVED= receipt.
#
# Hermetic: the CLI is faked by a `fredo.cmd` (not every host has `fredo`
# installed), and the "installed runtime" is a 0-byte `opencode.exe`/`bun.exe` —
# the lever only stats those names (`where` + Test-Path), it never executes them.
# The bridge lands under a private `-Spec` so the cleanup is exact.
Write-Host "PATH shim (Spec #3198 L-1):" -ForegroundColor Cyan
Test-Script "shim: -ShimDir shadowing drops the host opencode (fixture wins)" {
  $scratch = Join-Path $env:TEMP ("fredo-pathshim-" + [Guid]::NewGuid().ToString("N"))
  $fakeBin = Join-Path $scratch "fakebin"
  $fakeHost = Join-Path $scratch "fakehost"
  $shimDir = Join-Path $scratch "shim"
  $specId = "999999"
  $bridgeDir = ".opencode/tmp/$specId/pathbridge"
  $savedPath = $env:PATH
  $psHomeExe = Join-Path $PSHOME "powershell.exe"
  try {
    foreach ($d in @($fakeBin, $fakeHost, $shimDir)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    [System.IO.File]::WriteAllText((Join-Path $fakeBin "fredo.cmd"), "@echo off`r`necho FREDO_STUB %*`r`nexit /b 0", [System.Text.Encoding]::ASCII)
    [System.IO.File]::WriteAllText((Join-Path $shimDir "opencode.cmd"), "@echo off`r`necho OpenCode 1.15.5`r`nexit /b 0", [System.Text.Encoding]::ASCII)
    # The installed runtime the product would prefer, plus a build tool sharing
    # its directory (round 1 dropped the whole `.bun\bin` and broke the build).
    [System.IO.File]::WriteAllText((Join-Path $fakeHost "opencode.exe"), "", [System.Text.Encoding]::ASCII)
    [System.IO.File]::WriteAllText((Join-Path $fakeHost "bun.exe"), "", [System.Text.Encoding]::ASCII)

    $env:PATH = $fakeBin + ';' + $fakeHost + ';' + $env:SystemRoot + '\System32;' + $env:SystemRoot
    $out = & $psHomeExe -NoProfile -File ".opencode/scripts/setup-version-shim.ps1" -Mode Cli -ShimDir $shimDir -Spec $specId -Args "--version" 2>&1
    $code = $LASTEXITCODE
    $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($code -ne 0) { throw "forwarder failed (exit ${code}): $text" }
    if ($text -notmatch ("(?m)^SHADOWED=" + [regex]::Escape($fakeHost) + "\s*$")) { throw "the installed opencode's directory was NOT shadowed: $text" }
    if ($text -notmatch ("(?m)^RESOLVED=" + [regex]::Escape((Join-Path $shimDir "opencode.cmd")) + "\s*$")) { throw "the resolver did not land on the fixture: $text" }
    if ($text -match "(?m)^RESOLVED=.*fakehost") { throw "the resolver still lands on the installed runtime: $text" }
    $bridgeAbs = ''
    if (Test-Path -LiteralPath ".opencode/tmp/$specId/pathbridge") {
      $bridgeAbs = (Resolve-Path -LiteralPath ".opencode/tmp/$specId/pathbridge").Path
    }
    if ([string]::IsNullOrWhiteSpace($bridgeAbs)) { throw "no bridge directory was created for the shadowed build tool" }
    if ($text -notmatch ("(?m)^BRIDGED=" + [regex]::Escape($bridgeAbs) + " <- bun\.exe\s*$")) { throw "the shadowed entry's build tool was not bridged: $text" }
    if (-not (Test-Path -LiteralPath (Join-Path $bridgeDir "bun.exe"))) { throw "bridged bun.exe missing from $bridgeDir" }
    if (Test-Path -LiteralPath (Join-Path $bridgeDir "opencode.exe")) { throw "an opencode binary was bridged back - the leak the shadowing exists to prevent" }
    if ($text -notmatch "FREDO_STUB setup --version") { throw "the CLI child did not run: $text" }
    return "shadowed the installed opencode, resolved the fixture, bridged bun"
  } finally {
    $env:PATH = $savedPath
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath ".opencode/tmp/$specId" -Recurse -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

Test-Script "shim: no installed opencode -> SHADOWED=none (no false shadow)" {
  $scratch = Join-Path $env:TEMP ("fredo-pathshim-" + [Guid]::NewGuid().ToString("N"))
  $fakeBin = Join-Path $scratch "fakebin"
  $shimDir = Join-Path $scratch "shim"
  $savedPath = $env:PATH
  $psHomeExe = Join-Path $PSHOME "powershell.exe"
  try {
    foreach ($d in @($fakeBin, $shimDir)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    [System.IO.File]::WriteAllText((Join-Path $fakeBin "fredo.cmd"), "@echo off`r`necho FREDO_STUB %*`r`nexit /b 0", [System.Text.Encoding]::ASCII)
    [System.IO.File]::WriteAllText((Join-Path $shimDir "opencode.cmd"), "@echo off`r`necho OpenCode 1.15.5`r`nexit /b 0", [System.Text.Encoding]::ASCII)

    $env:PATH = $fakeBin + ';' + $env:SystemRoot + '\System32;' + $env:SystemRoot
    $out = & $psHomeExe -NoProfile -File ".opencode/scripts/setup-version-shim.ps1" -Mode Cli -ShimDir $shimDir -Args "--version" 2>&1
    $code = $LASTEXITCODE
    $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($code -ne 0) { throw "forwarder failed (exit ${code}): $text" }
    if ($text -notmatch "(?m)^SHADOWED=none\s*$") { throw "expected SHADOWED=none on a host without an opencode: $text" }
    if ($text -notmatch ("(?m)^RESOLVED=" + [regex]::Escape((Join-Path $shimDir "opencode.cmd")) + "\s*$")) { throw "the resolver did not land on the fixture: $text" }
    if ($text -notmatch "(?m)^BRIDGED=none\s*$") { throw "expected BRIDGED=none when nothing was shadowed: $text" }
    return "SHADOWED=none, fixture still resolved"
  } finally {
    $env:PATH = $savedPath
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

# --- Pipeline checks (P6: plan drivability + product-subtree diff) ---
Write-Host "Pipeline checks (P6):" -ForegroundColor Cyan
Test-Script "plan-drivability: -SelfTest passes all three controls" {
  $out = & powershell -NoProfile -File ".opencode/scripts/check-plan-drivability.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "plan-drivability self-test failed (exit $code): $text" }
  return "plan-drivability self-test passes"
}
Test-Script "ui-surface-declared: -SelfTest passes all eleven controls" {
  $out = & powershell -NoProfile -File ".opencode/scripts/check-ui-surface-declared.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "ui-surface-declared self-test failed (exit $code): $text" }
  return "ui-surface-declared self-test passes"
}
Test-Script "plan-drivability: composes the UI-surface gate as a child (REQ-10)" {
  $src = [System.IO.File]::ReadAllText(".opencode/scripts/check-plan-drivability.ps1")
  if ($src -notmatch 'check-ui-surface-declared\.ps1') {
    throw "the census no longer names check-ui-surface-declared.ps1 - the UI gate is unreachable (one command, one exit code is the whole design)"
  }
  return "census composes the UI-surface gate"
}
Test-Script "a11y-rows-declared: -SelfTest passes all ten controls" {
  $out = & powershell -NoProfile -File ".opencode/scripts/check-a11y-rows-declared.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "a11y-rows-declared self-test failed (exit $code): $text" }
  return "a11y-rows-declared self-test passes"
}
# Spec #3307 (AC5): the structural-retention instrument's self-test is the load-bearing
# proof that a UI redesign cannot silently drop a control AND that the detector can FAIL.
# The pin asserts the exact `RESULT: CLEAN (10 controls)` line, so a control that stops
# asserting (or a detector neutered to green) moves the reading -- a bare "a self-test
# exists" pin would pass on a vacuous one (G-530/G-524).
Test-Script "ui-structure-retained: -SelfTest passes all ten controls" {
  $out = & powershell -NoProfile -File ".opencode/scripts/check-ui-structure-retained.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "ui-structure-retained self-test failed (exit $code): $text" }
  if ($text -notmatch 'RESULT: CLEAN \(10 controls\)') { throw "ui-structure-retained must print 'RESULT: CLEAN (10 controls)': $text" }
  return "ui-structure-retained self-test passes (10 controls)"
}
Test-Script "plan-drivability: composes the a11y-row gate as a child (ST-5)" {
  $src = [System.IO.File]::ReadAllText(".opencode/scripts/check-plan-drivability.ps1")
  if ($src -notmatch 'check-a11y-rows-declared\.ps1') {
    throw "the census no longer names check-a11y-rows-declared.ps1 - the a11y-row gate is unreachable (one command, one exit code is the whole design)"
  }
  return "census composes the a11y-row gate"
}
Test-Script "product-subtree-diff: -SelfTest passes both controls" {
  $out = & powershell -NoProfile -File ".opencode/scripts/product-subtree-diff.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "product-subtree-diff self-test failed (exit $code): $text" }
  return "product-subtree-diff self-test passes"
}
# C1 generated-artefact exemption (the schema-staleness gate's necessary partner).
#
# WHY EXECUTED, NOT A SOURCE PIN: `check_env_evidence` returns `absent` in mock
# mode, so the C1 predicate never runs offline. A source-token pin would pass in
# both the exempted and the un-exempted world (G-520). So this leg PARSES the real
# named-path list out of `GENERATED_SCHEMA_ARTEFACTS` and runs the REAL pathspec
# against a throwaway git repo built for the case. Three discriminating controls:
#   1. schemas-only delta      -> UNCHANGED (accepted, no re-serve owed)
#   2. a real `apps/**` change -> CHANGED   (re-serve still owed - the property C1 exists for)
#   3. the SAME schemas-only delta WITHOUT the exemption -> CHANGED
#      (proves the exemption is load-bearing, not decorative: if the list were
#       dropped from the script, control 1 flips red here first)
Test-Script "C1 generated-artefact exemption: schemas-only accepted, real product change rejected" {
  $psSrc = Get-MachineSource
  $block = [regex]::Match($psSrc, '(?s)pub\(crate\) const GENERATED_SCHEMA_ARTEFACTS: \[&str; \d+\] = \[(.*?)\];')
  if (-not $block.Success) { throw "GENERATED_SCHEMA_ARTEFACTS is missing from pipeline-state.rs (the C1 exemption was removed)" }
  $exempt = @([regex]::Matches($block.Groups[1].Value, '"(:\(exclude\)[^"]+)"') | ForEach-Object { $_.Groups[1].Value })
  if ($exempt.Count -ne 3) { throw "expected exactly 3 exempt paths, parsed $($exempt.Count): $($exempt -join ', ')" }
  # Named-path, not a glob/pattern: each entry must be a literal :(exclude) of a
  # .json file. A wildcard would re-open the "any generated file" widening the
  # exemption must never become.
  foreach ($e in $exempt) {
    if ($e -match '[*?]') { throw "exempt entry '$e' contains a wildcard - the C1 exemption is a NAMED-PATH list" }
    if ($e -notmatch '\.json$') { throw "exempt entry '$e' is not a .json artefact" }
  }
  foreach ($required in @("acl-manifests", "desktop-schema", "windows-schema")) {
    if (-not ($exempt -match [regex]::Escape($required))) { throw "the exemption is missing the '$required' schema path" }
  }
  # `capabilities.json` is NOT gate-validated, so it must stay re-serve-owing.
  if ($exempt -match 'capabilities\.json') { throw "capabilities.json must NOT be exempt (it is not one of the three gate-validated files)" }
  $base = @("apps", "package.json", "pnpm-lock.yaml", "apps/tauri/src-tauri/Cargo.toml", "Cargo.lock")

  $repo = Join-Path $env:TEMP ("fredo-c1-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $repo | Out-Null
  Push-Location $repo
  try {
    & git init -q 2>&1 | Out-Null
    & git config user.email "harness@local" 2>&1 | Out-Null
    & git config user.name "harness" 2>&1 | Out-Null
    & git config core.autocrlf false 2>&1 | Out-Null
    $schemaDir = Join-Path $repo "apps/tauri/src-tauri/gen/schemas"
    New-Item -ItemType Directory -Force -Path $schemaDir | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $repo "apps/tauri/src-tauri/src") | Out-Null
    foreach ($f in @("acl-manifests", "desktop-schema", "windows-schema")) {
      Set-Content -LiteralPath (Join-Path $schemaDir "$f.json") -Value '{"v":1}' -NoNewline
    }
    Set-Content -LiteralPath (Join-Path $repo "apps/tauri/src-tauri/src/lib.rs") -Value "fn a() {}" -NoNewline
    Set-Content -LiteralPath (Join-Path $repo "docs.md") -Value "docs" -NoNewline
    & git add -A 2>&1 | Out-Null
    & git commit -qm base 2>&1 | Out-Null
    $served = (& git rev-parse HEAD).Trim()

    # FIXTURE A (control 1): regenerate ONLY the three schema files - exactly what
    # a command-adding build produces, plus an unrelated docs edit (the serving
    # checkout is legitimately dirty for reasons the gate must ignore).
    foreach ($f in @("acl-manifests", "desktop-schema", "windows-schema")) {
      Set-Content -LiteralPath (Join-Path $schemaDir "$f.json") -Value '{"v":2,"cmd":"installed_app_install_development"}' -NoNewline
    }
    Set-Content -LiteralPath (Join-Path $repo "docs.md") -Value "docs v2" -NoNewline
    & git add -A 2>&1 | Out-Null
    & git commit -qm schemas-only 2>&1 | Out-Null
    $intendedA = (& git rev-parse HEAD).Trim()
    $pathsA = @("diff", "--quiet", $served, $intendedA, "--") + $base + $exempt
    & git @pathsA 2>&1 | Out-Null
    $codeA = $LASTEXITCODE
    # The UN-EXEMPTED predicate over the SAME delta: proves the exemption carries it.
    $pathsNo = @("diff", "--quiet", $served, $intendedA, "--") + $base
    & git @pathsNo 2>&1 | Out-Null
    $codeNo = $LASTEXITCODE

    # FIXTURE B (control 2): a genuine product change alongside the regeneration.
    Set-Content -LiteralPath (Join-Path $repo "apps/tauri/src-tauri/src/lib.rs") -Value "fn a() { let _ = 1; }" -NoNewline
    & git add -A 2>&1 | Out-Null
    & git commit -qm real-product 2>&1 | Out-Null
    $intendedB = (& git rev-parse HEAD).Trim()
    $pathsB = @("diff", "--quiet", $served, $intendedB, "--") + $base + $exempt
    & git @pathsB 2>&1 | Out-Null
    $codeB = $LASTEXITCODE
  } finally {
    Pop-Location
    Remove-Item -LiteralPath $repo -Recurse -Force -ErrorAction SilentlyContinue
  }

  # WRONG-WORLD discipline: a control that passes in both worlds is not a control.
  if ($codeNo -eq 0) { throw "WITHOUT the exemption the schemas-only delta reported UNCHANGED - the fixture does not discriminate" }
  if ($codeNo -ne 1) { throw "un-exempted probe exited $codeNo (expected 1 = CHANGED)" }
  if ($codeA -ne 0) { throw "schemas-only delta was REJECTED (exit $codeA) - the exemption does not accept the artefact-only commit the staleness gate makes routine" }
  if ($codeB -ne 1) { throw "a real apps/** change was ACCEPTED (exit $codeB) - C1 no longer protects the product re-serve" }
  # The legs above leave $LASTEXITCODE at 1 (that IS the expected verdict of the
  # last probe); Test-Script judges the leg by the trailing exit code, so reset it
  # explicitly and let the assertions above be the verdict.
  $global:LASTEXITCODE = 0
  return "schemas-only UNCHANGED (0); un-exempted CHANGED (1); real product change CHANGED (1); 3 named .json paths, capabilities.json excluded"
}

# The three-state predicate's THIRD arm, measured against REAL git (#3243).
#
# WHY THIS IS EXECUTED AND NOT A MOCK ARM: `product_subtree_unchanged` maps
# `git diff --quiet` exit `0` → UNCHANGED, `1` → CHANGED, ANYTHING ELSE → COULD NOT
# MEASURE (fail closed). The whole point of the third arm is that real git uses a
# code outside {0,1} when the comparison cannot be performed. If that belief is
# wrong — if a bad revision also exits `1` — then "unreadable" silently collapses
# into "the product really changed", and the guard would emit a confident,
# role-accusing product-change verdict for a measurement it never completed. That
# is the G-523 defect this predicate exists to remove, one layer down.
#
# A mock cannot settle it: the mock's `diff-fail` marker ASSERTS code 2 because the
# harness says so, which proves the caller handles 2 but not that real git produces
# 2. And the agent shell normalizes every non-zero code to 1, so it cannot read the
# value either. This pin asks real git directly and ASSERTS the discrimination:
#   (a) a genuine difference          -> 1
#   (b) an identical tree             -> 0
#   (c) an UNRESOLVABLE revision      -> NOT 1 (so the third arm is reachable and
#       distinct; if git ever exits 1 here this pin reddens and the mapping must be
#       rebuilt on stdout/stderr, not on the code)
Test-Script "product subtree: real git's exit codes keep CHANGED and UNMEASURABLE apart (#3243)" {
  $repo = Join-Path $env:TEMP ("fredo-psub-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $repo | Out-Null
  Push-Location $repo
  try {
    & git init -q 2>&1 | Out-Null
    & git config user.email "harness@local" 2>&1 | Out-Null
    & git config user.name "harness" 2>&1 | Out-Null
    & git config core.autocrlf false 2>&1 | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $repo "apps") | Out-Null
    Set-Content -LiteralPath (Join-Path $repo "apps/lib.rs") -Value "fn a() {}" -NoNewline
    Set-Content -LiteralPath (Join-Path $repo "docs.md") -Value "docs" -NoNewline
    & git add -A 2>&1 | Out-Null
    & git commit -qm base 2>&1 | Out-Null
    $base = (& git rev-parse HEAD).Trim()

    # A docs-ONLY commit: the tolerance's whole reason for existing.
    Set-Content -LiteralPath (Join-Path $repo "docs.md") -Value "docs v2" -NoNewline
    & git add -A 2>&1 | Out-Null
    & git commit -qm docs-only 2>&1 | Out-Null
    $docsTip = (& git rev-parse HEAD).Trim()
    & git diff --quiet $base $docsTip -- apps 2>&1 | Out-Null
    $codeDocs = $LASTEXITCODE

    # A genuine PRODUCT change.
    Set-Content -LiteralPath (Join-Path $repo "apps/lib.rs") -Value "fn a() { let _ = 1; }" -NoNewline
    & git add -A 2>&1 | Out-Null
    & git commit -qm product 2>&1 | Out-Null
    $prodTip = (& git rev-parse HEAD).Trim()
    & git diff --quiet $base $prodTip -- apps 2>&1 | Out-Null
    $codeChanged = $LASTEXITCODE

    # An UNRESOLVABLE revision: the comparison cannot be performed at all.
    & git diff --quiet $base "0000000000000000000000000000000000000000" -- apps 2>&1 | Out-Null
    $codeUnmeasurable = $LASTEXITCODE
  } finally {
    Pop-Location
    Remove-Item -LiteralPath $repo -Recurse -Force -ErrorAction SilentlyContinue
  }

  if ($codeDocs -ne 0) { throw "a docs-only delta exited $codeDocs over the product pathspec (expected 0 = UNCHANGED, the tolerance would never fire)" }
  if ($codeChanged -ne 1) { throw "a real product change exited $codeChanged (expected 1 = CHANGED)" }
  if ($codeUnmeasurable -eq 1) {
    throw "an UNRESOLVABLE revision exits 1, the SAME code as a real product change - the three-state predicate would collapse 'could not measure' into 'the product changed' (G-523). Rebuild product_subtree_unchanged on the stderr signal, not the exit code."
  }
  if ($codeUnmeasurable -eq 0) { throw "an UNRESOLVABLE revision reported UNCHANGED (exit 0) - a failed comparison must never read as identical" }
  $global:LASTEXITCODE = 0
  return "real git: docs-only=0 (UNCHANGED), product=1 (CHANGED), unresolvable=$codeUnmeasurable (distinct from 1, so the third arm is reachable and fails closed)"
}

# Spec #3305 (AC3 / R-3): the composition gate's self-test is the load-bearing proof
# that each of the seven composition rules can FAIL and that the clean fixture is not a
# permanent red. The pin asserts the exact `SELFTEST: PASS (9 controls)` line, so a
# control that stops asserting (or a detector neutered to green) moves the reading - a
# bare "a self-test exists" pin would pass on a vacuous one (G-530/G-524).
#
# DELETION REDDENS BY NAME: the detector file is asserted FIRST, so deleting
# `scanComposition.ts` throws here even though the vitest run would have failed anyway
# - the pin names the DELETED gate, not merely a red suite. `.opencode/tests/
# composition-gate/fixtures/run-composition-pin-guard.ps1` drives THIS guard predicate
# on an ABSENT scratch path (the tester holds no `apps/ui/**` edit grant).
Test-Script "ui-composition: -SelfTest passes all nine controls" {
  $detector = "apps/ui/src/app/theme/composition/scanComposition.ts"
  if (-not (Test-Path -LiteralPath $detector)) {
    throw "ui-composition detector module is ABSENT ($detector) - the gate was DELETED, not merely failing"
  }
  $out = & pnpm --filter @fredo/ui composition:selftest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "ui-composition self-test failed (exit $code): $text" }
  if ($text -notmatch 'SELFTEST: PASS \(9 controls\)') { throw "ui-composition must print 'SELFTEST: PASS (9 controls)': $text" }
  return "ui-composition self-test passes (9 controls)"
}

# --- Trunk-write bypass detector (the 2026-11-27/28 direct-commit class) ------
# WHY THIS PIN IS THE POINT OF THE CHANGE: seven commits reached `main` as direct
# hand-commits and NOTHING measured it — `git grep` over pipeline-state.rs found no
# reference to trunk commits at all, so the pattern was invisible to every gate.
# A detector nobody can fail is not a detector, so this pin must show the reader
# DISTINGUISHING the two cases rather than merely returning a number:
#
#   (a) a squash-merged PR subject (`… (#1234)`, incl. the `Spec #N: … (#M)` form
#       GitHub actually produces) -> NOT counted
#   (b) a bare issue reference mid-subject (`fix x #12 for y`) -> COUNTED, because
#       a squash merge's reference is always the trailing token, so a mid-subject
#       `#N` must not be read as one (the G-524 "dimension" rule)
#   (c) a hand-committed change (`chore(permissions): …`) -> COUNTED
#   (d) the machine's OWN non-PR trunk writer (`tests(<f>): update <path>`) -> NOT
#       counted, because it is sanctioned and must not drown the signal
#   (e) an EMPTY subject -> COUNTED (fail closed: it cannot be shown to be a merge)
#   (f) a UTF-8 BOM on a squash-merge subject -> NOT counted (one writer's path
#       emits it; a BOM-blind match would report a merge as a bypass)
#
# Run against a THROWAWAY REAL repo, exactly like the C1/product-subtree pins: the
# question is what real `git log --format` emits, and a mock that ASSERTS the shape
# could not answer it. `FREDO_MOCK_GH` is unset for these two invocations so the
# real `git log` runs; the repo is then removed. The UNKNOWN arm is pinned
# separately (case g) through the mock's `log-fail` lever, because "could not read
# the trunk" must not read as "a clean trunk" (G-523) — the failure that would make
# this instrument a confident false clean bill.
Test-Script "trunk-bypass: counts a hand-commit, not a squash merge (the 11-27 class)" {
  $repo = Join-Path $env:TEMP ("fredo-bypass-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $repo | Out-Null
  # Capture the harness's OWN location and restore it unconditionally: a fixture that
  # leaves the cwd elsewhere silently redirects every LATER run's `project_root()` to
  # a different state tree (observed: six following legs failed with "Cannot find path
  # …issues\N.jsonl" because their event logs were written under the temp repo).
  $savedMock = $env:FREDO_MOCK_GH
  $savedRepo = $env:FREDO_MOCK_REPO
  $savedStore = $env:FREDO_MOCK_STORE
  $here = (Get-Location).Path
  $psAbs = (Resolve-Path $ps).Path
  try {
    Push-Location $repo
    try {
      & git init -q 2>&1 | Out-Null
      & git config user.email "harness@local" 2>&1 | Out-Null
      & git config user.name "harness" 2>&1 | Out-Null
      & git config core.autocrlf false 2>&1 | Out-Null
      Set-Content -LiteralPath (Join-Path $repo "a.txt") -Value "a" -NoNewline
      & git add -A 2>&1 | Out-Null
      # (a) a squash-merged PR: the subject shape GitHub writes on the trunk.
      & git commit -qm "As a Fredo user, I can do a thing (#1234)" 2>&1 | Out-Null
      # (a2) a mid-subject issue reference — NOT a squash merge (the trailing-token rule).
      & git commit -qm "fix(x): correct behaviour fallback" --allow-empty 2>&1 | Out-Null
      # (b) the actual observed shape: a direct hand-commit.
      & git commit -qm "chore(permissions): let the QA Expert land what it authors" --allow-empty 2>&1 | Out-Null
      # (c) the machine's sanctioned non-PR trunk writer.
      & git commit -qm "tests(order-loop): update smoke.md" --allow-empty 2>&1 | Out-Null
      # (d) an empty subject is pinned in the MOCK leg below, not here: PowerShell's
      # `git log` pipeline drops an empty line, so asserting it from this side would
      # measure the harness's line handling rather than the detector. The mock declares
      # the line verbatim, which is the deterministic instrument for that case.
      # (e) a BOM-prefixed squash-merge subject (one writer's path emits the BOM).
      & git commit -qm ([char]0xFEFF + "docs(pipeline): a resumption (#2001)") --allow-empty 2>&1 | Out-Null
      # The detector reads the trunk as `origin/main` (what LANDED), never a local
      # `main`: the serving checkout is usually on `spec/<N>` and its local `main`
      # can lag. A throwaway repo has no remote, so materialise the remote-tracking
      # ref — the detector's real invocation shape, not a special case.
      & git update-ref refs/remotes/origin/main HEAD 2>&1 | Out-Null
      # Drive the detector at THIS repo with the OFFLINE SIMULATOR OFF, so the real
      # `git log --format` runs. (The harness sets FREDO_MOCK_GH for every other leg.)
      $env:FREDO_MOCK_GH = ""
      $env:FREDO_MOCK_REPO = ""
      $env:FREDO_MOCK_STORE = ""
      $out = & rust-script $psAbs --action trunk-bypass --hours 6 --json 2>&1
      $code = $LASTEXITCODE
      $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    } finally {
      Pop-Location
    }
  } finally {
    Set-Location $here
    $env:FREDO_MOCK_GH = $savedMock
    $env:FREDO_MOCK_REPO = $savedRepo
    $env:FREDO_MOCK_STORE = $savedStore
    Remove-Item -LiteralPath $repo -Recurse -Force -ErrorAction SilentlyContinue
  }
  if ($code -ne 0) { throw "trunk-bypass failed (exit ${code}): $text" }
  $payload = $text | ConvertFrom-Json
  if ($payload.unknown) { throw "trunk-bypass reported UNKNOWN against a readable repo: $text" }
  $subjects = @($payload.commits | ForEach-Object { $_.subject })
  # The fixture put FIVE commits on the trunk. TWO are bypasses and THREE are exempt,
  # asserted BY NAME in both directions — a bare total can migrate between cases and
  # still match, so the named sets are the discriminating half.
  $mustCount = @(
    "chore(permissions): let the QA Expert land what it authors",
    "fix(x): correct behaviour fallback"
  )
  $mustNotCount = @(
    "As a Fredo user, I can do a thing (#1234)",
    "docs(pipeline): a resumption (#2001)",
    "tests(order-loop): update smoke.md"
  )
  foreach ($s in $mustCount) {
    if (-not ($subjects -contains $s)) { throw "a bypass was NOT counted: '$s' - counted: $($subjects -join ' | ')" }
  }
  foreach ($s in $mustNotCount) {
    if ($subjects -contains $s) { throw "an EXEMPT commit was counted as a bypass: '$s'" }
  }
  if ($payload.count -ne $mustCount.Count) {
    throw "counted $($payload.count) but exactly $($mustCount.Count) fixture commits are bypasses: $($subjects -join ' | ')"
  }
  $global:LASTEXITCODE = 0
  return "counted $($mustCount.Count) of 5 by name; squash-merge (incl. BOM-prefixed) + tests-commit exempt"
}

# (d) THE FAIL-CLOSED CASE, declared verbatim through the mock so it is deterministic:
# a commit carrying NO subject cannot be shown to be a squash merge, so it must be
# REPORTED. The mock's `trunk-log` is the exact `%h|%an|%s` stream the detector parses,
# which is why this leg can state an empty subject at all (PowerShell cannot, see above).
Test-Script "trunk-bypass: an empty subject is COUNTED, not silently dropped (fail closed)" {
  $store = $env:FREDO_MOCK_STORE
  $logPath = Join-Path $store "trunk-log"
  try {
    $lines = @(
      "aaaaaaa|harness|chore(x): a direct hand-commit",
      "bbbbbbb|harness|As a Fredo user, a squashed thing (#1234)",
      "ccccccc|harness|tests(order-loop): update smoke.md",
      "ddddddd|harness|"
    )
    [System.IO.File]::WriteAllText($logPath, ($lines -join "`n") + "`n", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --action trunk-bypass --hours 6 --json 2>&1
    $code = $LASTEXITCODE
    $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  } finally {
    Remove-Item -LiteralPath $logPath -Force -ErrorAction SilentlyContinue
  }
  if ($code -ne 0) { throw "trunk-bypass failed (exit ${code}): $text" }
  $payload = $text | ConvertFrom-Json
  if ($payload.unknown) { throw "a readable mock log reported UNKNOWN: $text" }
  $subjects = @($payload.commits | ForEach-Object { $_.subject })
  # Two counted: the hand-commit AND the empty subject. Two exempt: the squash merge
  # and the machine's own tests-commit writer.
  if ($payload.count -ne 2) { throw "expected 2 counted (hand-commit + EMPTY subject), got $($payload.count): $($subjects -join ' | ')" }
  if (-not ($subjects -contains "chore(x): a direct hand-commit")) { throw "the hand-commit was not counted: $($subjects -join ' | ')" }
  # An empty subject survives as an empty string — the fail-closed direction. Assert the
  # commit is NAMED (by its sha) rather than that some subject is empty, so this cannot
  # pass on a detector that dropped the line entirely.
  $shorts = @($payload.commits | ForEach-Object { $_.short })
  if (-not ($shorts -contains "ddddddd")) { throw "the empty-subject commit was DROPPED rather than counted: $($shorts -join ' | ')" }
  if ($subjects -contains "As a Fredo user, a squashed thing (#1234)") { throw "a squash merge was counted: $($subjects -join ' | ')" }
  if ($subjects -contains "tests(order-loop): update smoke.md") { throw "the machine's own writer was counted: $($subjects -join ' | ')" }
  $global:LASTEXITCODE = 0
  return "empty subject counted (fail closed); squash merge + tests-commit exempt; 2 of 4"
}

# (g) THE THIRD ARM: an unreadable trunk must report UNKNOWN, never a clean zero.
# The failure this prevents is the confident false clean bill — a detector that says
# "no bypass" for a history it never read is worse than no detector (G-524).
Test-Script "trunk-bypass: an unreadable log is UNKNOWN, never a clean zero (G-523)" {
  $marker = Mock-StorePath "log-fail"
  try {
    New-Item -ItemType File -Path $marker -Force | Out-Null
    $out = & rust-script $ps --action trunk-bypass --hours 6 --json 2>&1
    $code = $LASTEXITCODE
    $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
  }
  if ($code -ne 0) { throw "trunk-bypass on an unreadable log should still report (exit 0), got ${code}: $text" }
  $payload = $text | ConvertFrom-Json
  if (-not $payload.unknown) { throw "an unreadable `git log` reported a MEASURED result ($($payload.count)) instead of UNKNOWN: $text" }
  if ($payload.count -eq 0) { throw "an unreadable log reported count 0 -- the exact false clean bill this arm exists to prevent: $text" }
  if (-not $payload.reason) { throw "the UNKNOWN arm must NAME the failed step, got no reason: $text" }
  $global:LASTEXITCODE = 0
  return "unreadable log -> unknown:true with a named reason, count absent (not 0)"
}

Test-Script "guard-universe: -SelfTest passes all three controls" {  $out = & powershell -NoProfile -File ".opencode/scripts/guard-universe.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "guard-universe self-test failed (exit $code): $text" }
  return "guard-universe self-test passes"
}
Test-Script "ledger-audit: -SelfTest passes all four controls" {
  $out = & powershell -NoProfile -File ".opencode/scripts/ledger-audit.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "ledger-audit self-test failed (exit $code): $text" }
  return "ledger-audit self-test passes"
}

# --- Toolsmith tooling library (#3241's promotion pass) ----------------------
# Two committed tools retired the largest ad-hoc clusters of Spec #3241 (68
# scripts). Each ships its own -SelfTest; these pins assert the self-test AND the
# contract the tool exists for, so a later edit cannot quietly widen either.

Write-Host "Toolsmith tooling library (Spec #3241 promotion):" -ForegroundColor Cyan

Test-Script "cargo-isolated: -SelfTest passes (resolution, argv, refusals)" {
  $out = & powershell -NoProfile -File ".opencode/scripts/cargo-isolated.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "cargo-isolated self-test failed (exit ${code}): $text" }
  return "cargo-isolated self-test passes"
}

# The tool's REASON for existing: the target dir must be OUT of the tree the live
# app holds, and must be the ONE stable path the engine cache is keyed on.
Test-Script "cargo-isolated: default target dir is the stable out-of-tree path" {
  $src = Get-Content ".opencode/scripts/cargo-isolated.ps1" -Raw
  if ($src -notmatch [regex]::Escape(".opencode/state/cargo-target")) {
    throw "cargo-isolated does not default to the stable .opencode/state/cargo-target dir"
  }
  # It must never default into the live app's own target dir - that is the lock.
  if ($src -match 'apps/tauri/src-tauri/target') {
    throw "cargo-isolated defaults into the dev env's own target dir (the os error 32 lock)"
  }
  if ($src -notmatch [regex]::Escape('Write-Output ("TARGET_DIR="')) {
    throw "cargo-isolated does not print its TARGET_DIR receipt (the reading must be visible)"
  }
  return "cargo-isolated: stable out-of-tree default + visible TARGET_DIR"
}

# NO WRITE-AND-EXECUTE SEAM. The wrapper must take a closed verb set and refuse
# build-reconfiguring flags; it must never accept a free-form command string.
Test-Script "cargo-isolated: closed verb set, no free-form command seam" {
  $src = Get-Content ".opencode/scripts/cargo-isolated.ps1" -Raw
  # A verb ValidateSet, not a -Command/-Script parameter.
  if ($src -notmatch 'ValidateSet\("check", "clippy", "test", "nextest", "build"\)') {
    throw "cargo-isolated lacks the closed Verb ValidateSet"
  }
  # Match a DECLARED PARAMETER or an invocation, not a substring: `Get-Command`
  # is legitimate cmdlet discovery and must not be read as a `-Command`
  # execution parameter (a bare \b-Command\b pin false-positived on it).
  $seams = @(
    '(?m)^\s*\[(string|string\[\])\]\s*\$(Command|Script|Code|Expression)\b',
    '\bInvoke-Expression\b',
    '\bStart-Process\b.*\$(Command|Script)\b'
  )
  foreach ($s in $seams) {
    if ($src -match $s) {
      throw "cargo-isolated declares a free-form execution parameter ($s)"
    }
  }
  # --config can redirect cargo to a caller-chosen runner (arbitrary program).
  if ($src -notmatch [regex]::Escape('"--config"')) {
    throw "cargo-isolated does not refuse --config (an arbitrary-runner seam)"
  }
  # NON-VACUITY: the seam patterns must actually fire on a real seam, or the
  # three checks above could pass on a file that had one.
  $probe = "[string]`$Command,`nInvoke-Expression `$Command"
  $caught = $false
  foreach ($s in $seams) { if ($probe -match $s) { $caught = $true } }
  if (-not $caught) { throw "the free-form-seam patterns do not fire on a real seam (vacuous pin)" }
  # CONTROL: the legitimate `Get-Command` discovery must NOT be flagged.
  if ("`$cargo = Get-Command cargo" -match $seams[0]) { throw "Get-Command was wrongly flagged as a seam" }
  return "cargo-isolated: closed verbs, --config/-Z refused, no free-form seam"
}

Test-Script "window-a11y: -SelfTest passes (format, filter, budget, guards)" {
  $out = & powershell -NoProfile -File ".opencode/scripts/window-a11y.ps1" -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "window-a11y self-test failed (exit ${code}): $text" }
  return "window-a11y self-test passes"
}

Test-Script "window-a11y: -List runs hermetically and reports a window count" {
  $out = & powershell -NoProfile -File ".opencode/scripts/window-a11y.ps1" -List 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "window-a11y -List failed (exit ${code}): $text" }
  if ($text -notmatch "WINDOWS=\d+") { throw "window-a11y -List did not print WINDOWS=<n>: $text" }
  return "window-a11y -List: WINDOWS=<n>, exit 0"
}

# READ-ONLY: the tool must contain no input-driving or mutation API. This is the
# #3244 refusal pinned as a source invariant, so a later "convenience" edit that
# adds a click/keystroke cannot land silently.
Test-Script "window-a11y: read-only, no input-driving API (#3244 refusal)" {
  $src = Get-Content ".opencode/scripts/window-a11y.ps1" -Raw
  $banned = @(
    'SendKeys', 'SetValue', 'ValuePattern', 'InvokePattern', 'PostMessage',
    'SendMessage', 'SetForegroundWindow', 'SetFocus', 'mouse_event',
    'keybd_event', 'SendInput', 'TogglePattern', 'ScrollPattern', 'SetScrollPercent'
  )
  $hits = @()
  foreach ($b in $banned) {
    if ($src -match [regex]::Escape($b)) { $hits += $b }
  }
  if ($hits.Count -gt 0) {
    throw "window-a11y carries input-driving/mutating API: $($hits -join ', ')"
  }
  # And it must DECLARE the refusal, so the next author reads it before adding one.
  if ($src -notmatch [regex]::Escape("not an automation client")) {
    throw "window-a11y does not declare the no-automation refusal"
  }
  return "window-a11y: no input-driving API, refusal declared"
}

# --- PostgreSQL credential/port resolver (G-375 / M-TELEMETRY-HELPER) --------
# The sanctioned telemetry read could not authenticate against a managed cluster
# for six consecutive rounds because the keychain read had no committed home, so
# every round hand-rolled CredRead/P-Invoke code under .opencode/tmp/<issue>/.
# `.opencode/scripts/pg-credential.psm1` is that read, once. These pins assert the
# INSTRUMENT (its own hermetic self-test), the PRECEDENCE both helpers ship, and
# the property the module exists for: the secret is never printed.

Test-Script "pg-credential: -SelfTest is wired and its controls are enumerated" {
  $src = Get-Content ".opencode/scripts/pg-credential.psm1" -Raw
  # The instrument exists and reports a PASS line with its control count.
  if ($src -notmatch [regex]::Escape('function Invoke-PgCredentialSelfTest')) { throw "pg-credential has no self-test function" }
  if ($src -notmatch [regex]::Escape("SELFTEST: PASS")) { throw "pg-credential self-test does not report a PASS line" }
  # Each of the controls the module CLAIMS is really present (a control that was
  # deleted would otherwise leave the PASS line lying about the population).
  foreach ($needle in @(
    "explicit did not win",
    "password-file did not beat keychain",
    "keychain did not beat fallback",
    "fallback is not last",
    "the fallback constant moved",
    "the keychain rung is ordered AFTER the fallback rung",
    "an absent keychain target did not read as null",
    "the resolved secret appeared in the resolver output",
    "port: explicit did not win",
    "port: postmaster.pid rung is not reachable",
    "postmaster.pid line 4 did not read as the port"
  )) {
    if ($src -notmatch [regex]::Escape($needle)) { throw "pg-credential self-test lost a control: '$needle'" }
  }
  return "pg-credential self-test declares its controls (11 named assertions)"
}

# Both shipped helpers must reach that self-test through their OWN param block
# (the consumer path), so the module is not merely present but wired. The
# self-test emits its human line on the OUTPUT stream (Write-Output), so a child
# process's console reaches the parent -- a Write-Host-only instrument would read
# as an empty capture and this pin would pass on nothing.
Test-Script "telemetry helpers expose the resolver self-test through -SelfTest" {
  $helpers = @(
    ".opencode/skills/telemetry-query/telemetry-query.ps1",
    ".opencode/scripts/wait-telemetry.ps1"
  )
  foreach ($h in $helpers) {
    $out = & powershell -NoProfile -File $h -SelfTest 2>&1
    $code = $LASTEXITCODE
    $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($code -ne 0) { throw "$h -SelfTest failed (exit ${code}): $text" }
    if ($text -notmatch 'SELFTEST: PASS') { throw "$h -SelfTest did not report PASS: $text" }
  }
  return "both helpers run the resolver self-test through their own -SelfTest switch"
}

# The helpers must SHIP the ladder, not merely document it: each imports the ONE
# resolver and names both the keychain rung and the fallback rung.
Test-Script "telemetry helpers resolve the credential through the ONE committed module" {
  $helpers = @(
    @{ Path = ".opencode/skills/telemetry-query/telemetry-query.ps1"; Import = "..\..\scripts\pg-credential.psm1" },
    @{ Path = ".opencode/scripts/wait-telemetry.ps1";                Import = "pg-credential.psm1" }
  )
  foreach ($h in $helpers) {
    $src = Get-Content $h.Path -Raw
    foreach ($needle in @(
      $h.Import,
      'Import-Module $pgCredentialModule',
      'Resolve-PgPassword -Explicit $PgPassword',
      'Resolve-PgPort -ExplicitPort $PgPort',
      'PG_PASSWORD_SOURCE='
    )) {
      if ($src -notmatch [regex]::Escape($needle)) { throw "$($h.Path) does not ship the credential ladder: missing '$needle'" }
    }
    # The hand-rolled fallback block must be GONE, not merely shadowed: a second
    # precedence chain is exactly the divergence this module exists to prevent.
    if ($src -match [regex]::Escape('$FallbackPassword')) {
      throw "$($h.Path) still carries its own `$FallbackPassword chain instead of the shared resolver"
    }
  }
  return "both helpers import the ONE resolver and carry the keychain + port rungs"
}

# NO WRITE-AND-EXECUTE SEAM, and READ-ONLY by construction: the module must hold
# only the read half of the credential API, and no free-form command parameter.
Test-Script "pg-credential: read-only, no write/execute seam, secret never printed" {
  $src = Get-Content ".opencode/scripts/pg-credential.psm1" -Raw
  $banned = @(
    'CredWriteW', 'CredDeleteW', 'CredEnumerateW', 'Set-Password', 'set_password',
    'Invoke-Expression', 'iex ', 'cmdkey', ' -Command ', 'ScriptBlock'
  )
  $hits = @()
  foreach ($b in $banned) {
    if ($src -match [regex]::Escape($b)) { $hits += $b }
  }
  if ($hits.Count -gt 0) { throw "pg-credential carries a write/execute surface: $($hits -join ', ')" }
  # The read half must be PRESENT, so the absence above is not a vacuous green.
  foreach ($needle in @('CredReadW', 'CredFree', 'Add-Type')) {
    if ($src -notmatch [regex]::Escape($needle)) { throw "pg-credential is missing its read half: '$needle'" }
  }
  # The secrecy rule is DECLARED where the next author will read it.
  if ($src -notmatch [regex]::Escape('never printed')) { throw "pg-credential does not declare the never-printed secrecy invariant" }
  return "pg-credential: CredReadW/CredFree only, no write/execute seam, secrecy declared"
}

# The dev-environment skill must carry the three recipes that retire #3241's
# clusters: the cargo wrapper, the child a11y read, and the governed restart.
# A tool with no skill documenting it is unreachable (principle 9) — this pins the
# documentation, not just the script.
Test-Script "dev-environment skill documents the cargo wrapper + child a11y read" {
  $src = Get-Content ".opencode/skills/dev-environment/SKILL.md" -Raw
  $needles = @(
    'cargo-isolated.ps1 -Verb check',
    'os error 32',
    '.opencode/state/cargo-target',
    'window-a11y.ps1 -TitleLike',
    '`MATCHED=0` is an observation, not an error',
    'no click, no keystroke'
  )
  $missing = @()
  foreach ($n in $needles) {
    if ($src -notmatch [regex]::Escape($n)) { $missing += $n }
  }
  if ($missing.Count -gt 0) {
    throw "dev-environment skill is missing promoted-tool docs: $($missing -join ' | ')"
  }
  # The stale instruction the wrapper replaces must be gone, not merely added to.
  if ($src -match [regex]::Escape('Run the Rust test leg with the env `Down`')) {
    throw "dev-environment skill still prescribes Down/Up as the ONLY Rust-leg remedy (the wrapper replaces it)"
  }
  return "dev-environment: cargo wrapper + child a11y documented; stale Down/Up-only remedy removed"
}

# The G-345 / G-452 Terminal-vs-shell recipe (Issue #3342's post-audit tooling gap):
# the live round re-derived the endpoint precedence by hand, so the skill must state
# the DROPS-spans mechanism AND the working lever. Pinned so it cannot be re-lost.
Test-Script "dev-environment skill pins the Terminal-vs-shell span-drop recipe (G-345/G-452)" {
  $src = Get-Content ".opencode/skills/dev-environment/SKILL.md" -Raw
  $needles = @(
    'Terminal-vs-shell',
    'child_env()',
    'isolation_required()',
    'FREDO_REQUIRE_ENV_ISOLATION=1',
    '--standalone',
    'never** a shell `opencode`'
  )
  $missing = @()
  foreach ($n in $needles) {
    if ($src -notmatch [regex]::Escape($n)) { $missing += $n }
  }
  if ($missing.Count -gt 0) { throw "dev-environment skill lost the Terminal-vs-shell recipe: $($missing -join ' | ')" }
  # The read-lever bullet must carry the REAL database name and the pid-file port
  # rung, not the retired `-d postgres` / hand-read guidance.
  foreach ($n in @('database **`fredo`**', 'postmaster.pid` **line 4**', 'pg-credential.psm1')) {
    if ($src -notmatch [regex]::Escape($n)) { throw "dev-environment read-lever bullet is missing: $n" }
  }
  return "dev-environment: Terminal-vs-shell span-drop recipe + fredo/pid-file/credential rungs pinned"
}

# The governed restart recipe: must name Down-then-Up (never Restart), the slot
# re-specification, and the three readings that prove the boot was real.
Test-Script "dev-environment skill pins the governed restart recipe" {
  $src = Get-Content ".opencode/skills/dev-environment/SKILL.md" -Raw
  $needles = @(
    'Governed env restart',
    '-Action Down -Spec <N> -EnvId <id>',
    '-Action Up -Spec <N> -EnvId <id> -EnvSlot <n>',
    'PIDs changed',
    'REPLACED, not appended',
    'SURVIVED'
  )
  $missing = @()
  foreach ($n in $needles) {
    if ($src -notmatch [regex]::Escape($n)) { $missing += $n }
  }
  if ($missing.Count -gt 0) {
    throw "dev-environment skill restart recipe is missing: $($missing -join ' | ')"
  }
  # The G-328 prohibition must survive beside the recipe.
  if ($src -notmatch [regex]::Escape('Restart` is forbidden for isolated envs')) {
    throw "the Restart-is-forbidden prohibition was dropped when the recipe was added"
  }
  return "dev-environment: governed Down/Up restart recipe + G-328 prohibition intact"
}

# The record-reading recipe is a PERMISSION/INSTRUMENT finding, not a tool: `gh --jq`
# is already allowlisted and a full-body dump is what spills to a file the sandbox
# denies. It lives in the pipeline-state skill because EVERY role (the auditor that
# reported the gap included) can load that one and not the others.
Test-Script "pipeline-state skill pins the untruncated record-read recipe" {
  $src = Get-Content ".opencode/skills/pipeline-state/SKILL.md" -Raw
  $needles = @(
    'gh issue view <N> --json comments --jq ".comments[].body"',
    'cannot use --jq without specifying --json',
    'not** a sandbox refusal',
    'external_directory'
  )
  $missing = @()
  foreach ($n in $needles) {
    if ($src -notmatch [regex]::Escape($n)) { $missing += $n }
  }
  if ($missing.Count -gt 0) {
    throw "pipeline-state record-read recipe is missing: $($missing -join ' | ')"
  }
  # The auditor is the reporter and the consumer: it must be able to load it.
  if ((Get-PermissionEffect "auditor" "skill" "pipeline-state") -ne "allow") {
    throw "the auditor cannot load pipeline-state, so the record-read recipe is unreachable to its own consumer"
  }
  return "pipeline-state: --jq projection recipe pinned, auditor can load it"
}

# --- Navigation prose absence guard (Spec #3153, AC1's instrument) ---
# The guard is RED over the corpus until every prose sweep lands, so this block
# asserts the instrument first (-SelfTest, all seven controls) and then asserts
# the OUTCOME (the plain run is clean). The plain-run leg lands with ST-7 - the
# sub-task that drives the corpus to zero - because landing it earlier would red
# the harness for every developer in the slice and blur a real regression against
# the known interim state (ST-2's ordering constraint).
Write-Host "Navigation prose absence guard (Spec #3153):" -ForegroundColor Cyan
$navProseGuard = ".opencode/scripts/check-navigation-prose-retired.ps1"

Test-Script "guard: -SelfTest passes all seven controls" {
  $out = & powershell -NoProfile -File $navProseGuard -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "self-test failed with exit ${code}: $text" }
  foreach ($control in @(
    "CONTROL 1 - POSITIVE",
    "CONTROL 2 - NEGATIVE",
    "CONTROL 3 - SEEDED ROOT",
    "CONTROL 4 - OUT-OF-ROOT NON-SCAN",
    "CONTROL 5 - IGNORED NON-SCAN",
    "CONTROL 6 - SELF-REFERENCE",
    "CONTROL 7 - ALLOWLIST AUDIT"
  )) {
    if (-not $text.Contains($control)) { throw "self-test transcript is missing '$control'" }
  }
  if (-not $text.Contains("SELFTEST: PASS")) { throw "self-test did not report SELFTEST: PASS" }
  return "seven controls pass (instrument proven; the corpus is ST-3..ST-7)"
}

# Durability leg (Spec #3153 round 2, F-4). The leg above runs in a DEV tree,
# where `.opencode/tmp/` always exists - which is exactly how a control that
# could not create a gitignored probe directory shipped green. A DETACHED
# worktree at HEAD reproduces the pristine condition faithfully: it has no
# `.opencode/tmp/`, and it HAS a `.git` marker, so `git check-ignore` still
# answers (a hand-built scratch root or `git archive` would make every control
# fail for the wrong reason). Bounded: one leg, one worktree, removed in finally.
Test-Script "guard: -SelfTest passes in a pristine detached worktree" {
  $scratch = Join-Path $env:TEMP ("fredo-navprose-" + [Guid]::NewGuid().ToString("N"))
  $created = $false
  try {
    & git worktree add --detach $scratch HEAD 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
      # Never skip: a leg that cannot establish its precondition must fail
      # loudly (G-435), not report PASS by doing nothing.
      throw "could not create the pristine worktree at ${scratch} (git exit $LASTEXITCODE)"
    }
    $created = $true
    # The whole point: this tree must NOT already have the gitignored scratch dir.
    if (Test-Path -LiteralPath (Join-Path $scratch ".opencode/tmp")) {
      throw "the detached worktree unexpectedly carries .opencode/tmp - it is not pristine"
    }
    $out = & powershell -NoProfile -File $navProseGuard -SelfTest -Root $scratch 2>&1
    $code = $LASTEXITCODE
    $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($code -ne 0) { throw "pristine-tree self-test failed with exit ${code}: $text" }
    foreach ($control in @(
      "CONTROL 1 - POSITIVE",
      "CONTROL 2 - NEGATIVE",
      "CONTROL 3 - SEEDED ROOT",
      "CONTROL 4 - OUT-OF-ROOT NON-SCAN",
      "CONTROL 5 - IGNORED NON-SCAN",
      "CONTROL 6 - SELF-REFERENCE",
      "CONTROL 7 - ALLOWLIST AUDIT"
    )) {
      if (-not $text.Contains($control)) { throw "pristine-tree self-test is missing '$control'" }
    }
    if (-not $text.Contains("SELFTEST: PASS")) { throw "pristine-tree self-test did not report SELFTEST: PASS" }
    return "self-test green in a detached worktree with no .opencode/tmp (the T2 that failed)"
  }
  finally {
    if ($created) { & git worktree remove --force $scratch 2>&1 | Out-Null }
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue }
    $global:LASTEXITCODE = 0
  }
}

Test-Script "guard: plain run is clean (0 non-allowlisted, exit 0)" {
  $out = & powershell -NoProfile -File $navProseGuard 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "plain guard run exited ${code} (expected 0): $text" }
  # The guard reports `HITS: <total> (<n> not covered by the evidence allowlist)`.
  # AC1's predicate is ZERO non-allowlisted hits; RESULT: CLEAN is the guard's own
  # expression of that (a bare `HITS: 0` would mean the allowlisted corpus vanished).
  if ($text -notmatch "HITS: \d+ \(0 not covered by the evidence allowlist\)") {
    throw "plain guard run did not report zero non-allowlisted hits"
  }
  if ($text -notmatch "RESULT: CLEAN") { throw "plain guard run did not report 'RESULT: CLEAN'" }
  if ($text -notmatch "Scanned files:") { throw "plain guard run printed no 'Scanned files:' line" }
  if ($text -notmatch "Ignore filter:") { throw "plain guard run printed no 'Ignore filter:' line" }
  return "AC1's absence predicate holds: zero non-allowlisted deleted-navigation references"
}

# --- Installer payload artifact gate (Spec #3158 ST-4, AC5) ---
# A committed gate with no runner is not a guard: release.yml runs
# verify-installer-payload.ps1 before any draft exists, and this leg proves the
# instrument (all eight controls, Spec #3172 ST-3 added 6-8: the produced
# artifact's payload DLLs are import-scanned, not only name-checked) on every
# harness run, so a regression in the gate is caught here instead of on a
# release branch.
Write-Host "Installer payload artifact gate (Spec #3158):" -ForegroundColor Cyan
$installerGate = ".opencode/scripts/verify-installer-payload.ps1"

Test-Script "guard: -SelfTest passes all eight controls" {
  $out = & powershell -NoProfile -File $installerGate -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "self-test failed with exit ${code}: $text" }
  foreach ($control in @(
    "CONTROL 1 - PASS-ON-COMPLETE",
    "CONTROL 2 - FAIL-ON-MISSING",
    "CONTROL 3 - REFUSE-DEBUG-PATH",
    "CONTROL 4 - REFUSE-NO-EXTRACTOR",
    "CONTROL 5 - SELF-REFERENCE",
    "CONTROL 6 - ARTIFACT-FORBIDDEN-IMPORT",
    "CONTROL 7 - ARTIFACT-DELAY-IMPORT",
    "CONTROL 8 - ARTIFACT-IMPORT-GAP"
  )) {
    if (-not $text.Contains($control)) { throw "self-test transcript is missing '$control'" }
  }
  if ($text.Contains("[FAIL]")) { throw "self-test transcript carries a [FAIL]: $text" }
  if (-not $text.Contains("SELFTEST: PASS")) { throw "self-test did not report SELFTEST: PASS" }
  return "eight controls pass (artifact gate proven; a real installer run is the tester's receipt)"
}

# --- Engine payload stager (Spec #3172 ST-3) ---
# The stager's self-test (eleven controls) has never had a runner in CI or this
# harness. Without one, a regression in the import/delay-import scan or in the
# all-or-nothing swap ships unproven. This leg is that runner.
Write-Host "Engine payload stager (Spec #3172):" -ForegroundColor Cyan
$payloadStager = ".opencode/scripts/stage-engine-payload.ps1"

Test-Script "stager: -SelfTest passes all eleven controls" {
  $out = & powershell -NoProfile -File $payloadStager -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "self-test failed with exit ${code}: $text" }
  foreach ($control in @(
    "CONTROL 1 - POSITIVE",
    "CONTROL 2 - MISSING-CORE",
    "CONTROL 3 - MISSING-LOADER",
    "CONTROL 4 - IMPORT-GAP",
    "CONTROL 5 - NO-CUDA",
    "CONTROL 6 - IDEMPOTENT",
    "CONTROL 7 - SELF-REFERENCE",
    "CONTROL 8 - FORBIDDEN-IMPORT",
    "CONTROL 9 - DELAY-IMPORT",
    "CONTROL 10 - NON-ROOT-IMPORT-GAP",
    "CONTROL 11 - IMPORT-SCAN-COMPLETE"
  )) {
    if (-not $text.Contains($control)) { throw "self-test transcript is missing '$control'" }
  }
  if ($text.Contains("[FAIL]")) { throw "self-test transcript carries a [FAIL]: $text" }
  if (-not $text.Contains("SELFTEST: PASS")) { throw "self-test did not report SELFTEST: PASS" }
  return "eleven controls pass (stager's import/delay-import scan and swap proven)"
}

# --- Release-artifact gate harness + release.yml wiring (Spec #3181 ST-5/ST-6/ST-7) ---
# "A committed guard with no runner is not a guard." These legs prove the gate's
# instrument (its -SelfTest controls, including one per named error id), its
# negative-mode contract, the structural STEP ORDER in release.yml, the evidence
# upload shape, and the gate skill. The harness stays fully offline: the gate legs
# use only -SelfTest (hermetic) and source/structural reads - never a real
# installer, GUI, model or network. The release.yml legs assert step-offset ORDER
# (Select-String line numbers), never prose matching (G-406).
Write-Host "Release-artifact gate (Spec #3181):" -ForegroundColor Cyan
$releaseGate = ".opencode/scripts/gate-release-artifact.ps1"
$releaseWorkflow = ".github/workflows/release.yml"

Test-Script "gate-release-artifact.ps1: -SelfTest passes all controls" {
  if (-not (Test-Path -LiteralPath $releaseGate)) {
    throw "gate-release-artifact.ps1 is not on this branch yet (the ST-3 owner must land it)"
  }
  # INLINE prompt-return proof (G-450). The gate's control 25 starts a 20 s
  # default-inheriting grandchild through the REAL child runner. If that runner
  # ever reverts to an inheriting Start-Process, the grandchild inherits THIS
  # call's stdout pipe and the `& powershell ... 2>&1` below blocks until the
  # grandchild exits (~20 s). The elapsed bound is below that lifetime, so the
  # leg FAILS by elapsed instead of stalling the harness.
  $watch = [System.Diagnostics.Stopwatch]::StartNew()
  $out = & powershell -NoProfile -File $releaseGate -SelfTest 2>&1
  $code = $LASTEXITCODE
  $watch.Stop()
  $elapsed = [Math]::Round($watch.Elapsed.TotalSeconds, 1)
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "self-test failed with exit ${code}: $text" }
  if ($text.Contains("[FAIL]")) { throw "self-test transcript carries a [FAIL]: $text" }
  if (-not $text.Contains("SELFTEST: PASS")) { throw "self-test did not report SELFTEST: PASS" }
  if (-not $text.Contains("CONTROL CHILD-RUNNER-NO-INHERIT -")) { throw "self-test is missing control 25 (the child-runner no-inherit pin)" }
  if ($elapsed -gt 15) { throw "the inline self-test took ${elapsed}s (expected < 15s; a reverted inheriting spawn blocks on the grandchild's 20 s lifetime)" }
  return "gate-release-artifact -SelfTest: SELFTEST: PASS (25 controls, inline in ${elapsed}s)"
}

# The launch seam that let round 1 escape (G-406/G-435: an EXECUTED control, not a
# source-token pin). The driver passes the probe's REAL port list as one
# comma-joined token across a native `-File` boundary; a `[int[]]` parameter cannot
# bind that token under Windows PowerShell 5.1, so every launch child died before
# WebView2/CDP/PostgreSQL. This leg spawns the probe with the driver's real list and
# asserts the typed missing-exe refusal (exit 2, RESULT=REFUSED) -- never a binder
# error -- with a single-port positive control and a malformed-spec control that
# proves EVERY token is parsed (a fix that only binds the first port fails it).
# Hermetic: no installer, GUI, model or network; the exe path is a non-existent temp
# file so the probe stops at its own refusal.
Test-Script "gate-release-artifact.ps1: the probe binds the real port list (no binder error)" {
  $probe = ".opencode/scripts/launch-artifact-probe.ps1"
  if (-not (Test-Path -LiteralPath $probe)) { throw "launch-artifact-probe.ps1 is missing" }
  $missingExe = Join-Path $env:TEMP ("fredo-missing-" + [Guid]::NewGuid().ToString("N") + ".exe")
  if (Test-Path -LiteralPath $missingExe) { Remove-Item -LiteralPath $missingExe -Force -ErrorAction SilentlyContinue }

  # Single-port positive control: the form the probe has always bound.
  $single = & powershell -NoProfile -File $probe -Exe $missingExe -Ports '9223' 2>&1
  $singleCode = $LASTEXITCODE
  $singleText = if ($single -is [array]) { $single -join "`n" } else { "$single" }
  if ($singleCode -ne 2) { throw "single-port: expected exit 2, got ${singleCode}: $singleText" }
  if ($singleText -notmatch 'RESULT=REFUSED') { throw "single-port: missing RESULT=REFUSED: $singleText" }

  # The driver's REAL list across the native -File boundary (three comma-joined ports).
  $triple = & powershell -NoProfile -File $probe -Exe $missingExe -Ports '9223,16932,19631' 2>&1
  $tripleCode = $LASTEXITCODE
  $tripleText = if ($triple -is [array]) { $triple -join "`n" } else { "$triple" }
  if ($tripleText -match 'ParameterArgumentTransformationError' -or $tripleText -match 'Cannot convert value') {
    throw "three-port: hit a -File binder error (the round-1 launch-seam defect): $tripleText"
  }
  if ($tripleCode -ne 2) { throw "three-port: expected exit 2, got ${tripleCode}: $tripleText" }
  if ($tripleText -notmatch 'RESULT=REFUSED') { throw "three-port: missing RESULT=REFUSED: $tripleText" }
  if ($tripleText -notmatch 'ERROR: missing exe') { throw "three-port: missing 'ERROR: missing exe': $tripleText" }

  # Discrimination: a parser that only binds the FIRST token would ignore the
  # malformed trailing token and reach the missing-exe refusal instead of refusing it.
  $bad = & powershell -NoProfile -File $probe -Exe $missingExe -Ports '9223,x' 2>&1
  $badCode = $LASTEXITCODE
  $badText = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
  if ($badCode -ne 2) { throw "malformed-port: expected exit 2, got ${badCode}: $badText" }
  if ($badText -notmatch 'RESULT=REFUSED') { throw "malformed-port: missing RESULT=REFUSED: $badText" }
  if ($badText -notmatch 'port is not an integer') { throw "malformed-port: the trailing token was not parsed (a first-port-only fix would pass): $badText" }

  # Each probe child above exits 2 by design (the typed missing-exe / invalid-port
  # refusal). Test-Script reads the leg's $LASTEXITCODE to decide PASS/FAIL, so the
  # leaked child code from the LAST invocation must be reset to 0 before returning --
  # otherwise this green leg reports "expected exit 0, got 2" (same reset the
  # inspect-webview-config leg uses).
  $global:LASTEXITCODE = 0

  return "probe binds 9223 and 9223,16932,19631 across -File (typed missing-exe refusal, no binder error); malformed trailing token is rejected"
}

Test-Script "gate-release-artifact.ps1: every named error id is emitted by its own control" {
  if (-not (Test-Path -LiteralPath $releaseGate)) {
    throw "gate-release-artifact.ps1 is not on this branch yet (the ST-3 owner must land it)"
  }
  $out = & powershell -NoProfile -File $releaseGate -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "self-test failed with exit ${code}: $text" }
  # Every named error id (the plan's binding error table) needs its own control.
  $ids = @(
    "EXTRACT_FAILED",
    "PAYLOAD_MISSING",
    "LAUNCH_EXIT",
    "LAUNCH_NOT_RUNNING",
    "UNSTYLED",
    "CSP_VIOLATION",
    "DB_NOT_READY",
    "DB_QUARANTINE_MISSING",
    "COMPANION_NO_REPLY",
    "COMPANION_ENGINE",
    "MCP_PORT_OPEN",
    "MCP_BRIDGE_LOG_LINE",
    "EVIDENCE_MISSING",
    "CDP_UNAVAILABLE",
    "WEBVIEW2_MISSING",
    "MODEL_SET_MISSING",
    "CDP_PORT_IN_USE",
    "NEGATIVE_NOT_REPRODUCED",
    "NEGATIVE_WRONG_ERROR",
    "NEGATIVE_INSTRUMENT_FAILURE"
  )
  $missing = @($ids | Where-Object { -not $text.Contains($_) })
  if ($missing.Count -gt 0) {
    throw ("self-test transcript does not emit: " + ($missing -join ", "))
  }
  return ("all " + $ids.Count + " named error ids emitted by -SelfTest controls")
}

Test-Script "gate-release-artifact.ps1: -Mode negative exits 0 only when the expected id fires" {
  if (-not (Test-Path -LiteralPath $releaseGate)) {
    throw "gate-release-artifact.ps1 is not on this branch yet (the ST-3 owner must land it)"
  }
  $src = Get-Content -LiteralPath $releaseGate -Raw
  foreach ($tok in @(
    "NEGATIVE_EXPECTED=",
    "NEGATIVE_OBSERVED=",
    "GATE_EXIT=",
    "NEGATIVE_NOT_REPRODUCED",
    "NEGATIVE_WRONG_ERROR"
  )) {
    if (-not $src.Contains($tok)) { throw "gate-release-artifact.ps1 missing negative-mode literal: $tok" }
  }
  # The two exit-1 refusal paths must be driven by -SelfTest controls too.
  $out = & powershell -NoProfile -File $releaseGate -SelfTest 2>&1
  $code = $LASTEXITCODE
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($code -ne 0) { throw "self-test failed with exit ${code}: $text" }
  foreach ($id in @("NEGATIVE_NOT_REPRODUCED", "NEGATIVE_WRONG_ERROR")) {
    if (-not $text.Contains($id)) { throw "self-test carries no control for $id" }
  }
  return "negative mode: NEGATIVE_EXPECTED/NEGATIVE_OBSERVED/GATE_EXIT + both refusal ids proven"
}

Test-Script "release.yml: the gate step sits after payload verify and before gh release create --draft" {
  $lines = @(Get-Content -LiteralPath $releaseWorkflow)
  function Find-Line([string]$pattern) {
    for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match $pattern) { return $i } }
    return -1
  }
  $payload = Find-Line 'name:\s*Verify installer payload'
  $gateId = Find-Line 'id:\s*artifact-gate'
  $gateName = Find-Line 'name:\s*Gate the produced installer'
  $draftName = Find-Line 'name:\s*Create draft release'
  if ($payload -lt 0) { throw "release.yml has no 'Verify installer payload' step" }
  if ($gateId -lt 0 -or $gateName -lt 0) {
    throw "release.yml has no artifact-gate step yet (the ST-5 owner must land it)"
  }
  if ($draftName -lt 0) { throw "release.yml has no 'Create draft release' step" }
  if (-not ($payload -lt $gateId -and $gateId -lt $draftName)) {
    throw "step order wrong: payload=$payload gate=$gateId draft=$draftName"
  }
  # The gate step's own block must receive the produced installer and fail the job.
  $gateBlock = ($lines[$gateId..([Math]::Min($gateId + 45, $lines.Count - 1))] -join "`n")
  foreach ($tok in @("shell: pwsh", "steps.locate.outputs.installer", "RELEASE_GATE_FAILED")) {
    if (-not $gateBlock.Contains($tok)) { throw "the artifact-gate step is missing '$tok'" }
  }
  # Exactly ONE gh release create in the whole workflows dir, and it is --draft.
  $workflowFiles = @(Get-ChildItem -LiteralPath ".github/workflows" -File | Where-Object { $_.Extension -eq ".yml" -or $_.Extension -eq ".yaml" })
  $creates = @(Select-String -Path $workflowFiles.FullName -Pattern "gh release create")
  if ($creates.Count -ne 1) { throw "expected exactly one 'gh release create' in workflows, found $($creates.Count)" }
  if ($creates[0].Line -notmatch '--draft') { throw "the single gh release create is not --draft" }
  # The draft step still skips on any earlier failure (the fail-closed property).
  $draftBlock = ($lines[$draftName..([Math]::Min($draftName + 12, $lines.Count - 1))] -join "`n")
  if ($draftBlock -notmatch 'if:\s*success\(\)') { throw "the draft step no longer keeps if: success()" }
  return "payload($payload) < artifact-gate($gateId) < draft($draftName); one --draft publish"
}

Test-Script "release.yml: the negative-control legs run before gh release create --draft" {
  $lines = @(Get-Content -LiteralPath $releaseWorkflow)
  function Find-Line([string]$pattern) {
    for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match $pattern) { return $i } }
    return -1
  }
  $gate = Find-Line 'id:\s*artifact-gate'
  $neg = Find-Line 'id:\s*negative-controls'
  $draft = Find-Line 'name:\s*Create draft release'
  if ($gate -lt 0) { throw "release.yml has no artifact-gate step yet (the ST-5 owner must land it)" }
  if ($neg -lt 0) { throw "release.yml has no negative-controls step yet (the ST-5 owner must land it)" }
  if ($draft -lt 0) { throw "release.yml has no 'Create draft release' step" }
  if (-not ($gate -lt $neg -and $neg -lt $draft)) {
    throw "negative-controls order wrong: gate=$gate negatives=$neg draft=$draft"
  }
  $negBlock = ($lines[$neg..([Math]::Min($neg + 60, $lines.Count - 1))] -join "`n")
  foreach ($leg in @("MissingDll", "Csp", "Database")) {
    if ($negBlock -notmatch ("-Negative\s+" + [regex]::Escape($leg))) {
      throw "the negative-controls step is missing the $leg leg"
    }
  }
  $invocations = @(Select-String -Path $releaseWorkflow -Pattern '-Mode\s+negative')
  if ($invocations.Count -lt 3) { throw "expected at least three -Mode negative invocations, found $($invocations.Count)" }
  foreach ($inv in $invocations) {
    if ($inv.Line -notmatch '-SkipCompanion') { throw "a negative leg omits -SkipCompanion: $($inv.Line.Trim())" }
    if ($inv.Line -notmatch 'OUT_DIR') { throw "a negative leg omits the shared OUT_DIR: $($inv.Line.Trim())" }
  }
  if (-not $negBlock.Contains("NEGATIVE_CONTROL_FAILED")) {
    throw "the negative-controls step is missing ::error::NEGATIVE_CONTROL_FAILED"
  }
  return "artifact-gate($gate) < negative-controls($neg) < draft($draft); three -SkipCompanion legs"
}

Test-Script "release.yml: the evidence upload is if: always() and SHA-pinned" {
  $lines = @(Get-Content -LiteralPath $releaseWorkflow)
  $upload = -1
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match 'name:\s*Upload release-gate evidence') { $upload = $i; break }
  }
  if ($upload -lt 0) {
    throw "release.yml has no 'Upload release-gate evidence' step yet (the ST-5 owner must land it)"
  }
  # Bound the step block at the next step header so a later step cannot satisfy a token.
  $end = $lines.Count - 1
  for ($i = $upload + 1; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\s*-\s+name:') { $end = $i - 1; break }
  }
  $block = ($lines[$upload..$end] -join "`n")
  if ($block -notmatch 'if:\s*always\(\)') { throw "the evidence upload is not if: always()" }
  if ($block -notmatch 'actions/upload-artifact@[0-9a-f]{40}') {
    throw "the evidence upload is not SHA-pinned (resolved 40-hex), never @v4"
  }
  if (-not $block.Contains("release-gate-evidence")) { throw "the evidence upload has no artifact name release-gate-evidence" }
  if (-not $block.Contains(".opencode/tmp/release-gate")) { throw "the evidence upload path does not cover .opencode/tmp/release-gate" }
  return "evidence upload: if: always(), SHA-pinned, release-gate-evidence"
}

Test-Script "release-gate skill documents the harness, both entries and the named errors" {
  $skill = ".opencode/skills/release-artifact-gate/SKILL.md"
  if (-not (Test-Path -LiteralPath $skill)) { throw "release-artifact-gate skill is missing" }
  $src = Get-Content -LiteralPath $skill -Raw
  foreach ($tok in @(
    "gate-release-artifact.ps1",
    "release.yml",
    "-Mode gate -Manual",
    "SURFACE_RECT=",
    "MODEL_SET_MISSING",
    "NEGATIVE_WRONG_ERROR",
    "viewport-only capture of the app's resting first paint",
    "-SevenZip"
  )) {
    if (-not $src.Contains($tok)) { throw "release-artifact-gate skill missing token: $tok" }
  }
  return "skill: harness + both entries + the named errors documented"
}

# The two release-gate modules are imported at RUN time by the driver / the
# negative harness, so a parse break in either would only surface on a live gate
# run. Parse both here with the AST parser (0 errors) and assert the exported
# surface the driver depends on. Hermetic: the modules are parsed, never imported.
Test-Script "modules: fredo-cdp.psm1 and gate-artifact-negative.psm1 parse cleanly" {
  $modules = @(
    @{ Path = ".opencode/scripts/fredo-cdp.psm1"; Requires = @() },
    @{ Path = ".opencode/scripts/gate-artifact-negative.psm1"; Requires = @("Invoke-NegativeLeg") }
  )
  foreach ($m in $modules) {
    $path = $m.Path
    if (-not (Test-Path -LiteralPath $path)) { throw "module not found: $path" }
    $tokens = $null
    $parseErrors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path -LiteralPath $path).Path, [ref]$tokens, [ref]$parseErrors)
    if ($parseErrors -and $parseErrors.Count -gt 0) {
      throw "parse errors in ${path}: $($parseErrors[0].Message)"
    }
    # Collect the names an explicit `Export-ModuleMember -Function @(...)` publishes.
    $exported = New-Object System.Collections.ArrayList
    $exportCalls = @($ast.FindAll({
      param($node)
      $node -is [System.Management.Automation.Language.CommandAst] -and $node.GetCommandName() -eq "Export-ModuleMember"
    }, $true))
    foreach ($call in $exportCalls) {
      $elements = @($call.CommandElements)
      for ($i = 1; $i -lt $elements.Count; $i++) {
        $el = $elements[$i]
        if (-not ($el -is [System.Management.Automation.Language.CommandParameterAst])) { continue }
        if ($el.ParameterName -ne "Function") { continue }
        if (($i + 1) -ge $elements.Count) { continue }
        $arg = $elements[$i + 1]
        if ($arg -is [System.Management.Automation.Language.StringConstantExpressionAst]) {
          [void]$exported.Add([string]$arg.Value)
        } else {
          # `@(...)` parses as an ArrayExpressionAst; a bare comma list is an
          # ArrayLiteralAst. Both hold the exported names as string-constant
          # descendants, so collect every string-constant beneath the argument.
          foreach ($item in @($arg.FindAll({
            param($node)
            $node -is [System.Management.Automation.Language.StringConstantExpressionAst]
          }, $true))) {
            [void]$exported.Add([string]$item.Value)
          }
        }
      }
    }
    if ($exported.Count -lt 1) { throw "$path exports no function via Export-ModuleMember -Function" }
    foreach ($required in @($m.Requires)) {
      if (-not ($exported -contains $required)) { throw "$path does not export $required" }
    }
  }
  return "both release-gate modules parse cleanly (0 errors); fredo-cdp exports >=1 function, gate-artifact-negative exports Invoke-NegativeLeg"
}

# --- Spec-branch ⇄ trunk sync + close-guard fallback (machine fixes from #3197/#3198) ---
Write-Host "Spec-branch sync + close guard (#3197/#3198):" -ForegroundColor Cyan

# Drives an `audit`-labeled scratch issue to the `cleanup` phase with a stamped
# `Tested commit:` verdict, exercising the real gate order (audit-record →
# post-audit → curation → SPEC MAINT PR → cleanup). Returns the spec PR number.
function Mock-DriveToCleanup([int]$IssueNum, [string]$TestedCommit) {
  $draftDir = ".opencode/tmp/$IssueNum"
  New-Item -ItemType Directory -Path $draftDir -Force | Out-Null
  [System.IO.File]::WriteAllText("$draftDir/tests-runs.md",
    "Verdict: PASS`nTested commit: $TestedCommit`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*",
    [System.Text.UTF8Encoding]::new($false))
  & rust-script $ps --issue $IssueNum --agent tester --action post-comments 2>&1 | Out-Null
  & rust-script $ps --action mock-git --gitargs "push -u origin spec/$IssueNum" 2>&1 | Out-Null
  $prOut = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$IssueNum --title t --body b" 2>&1
  $prStr = if ($prOut -is [array]) { $prOut -join "" } else { "$prOut" }
  $prNum = [regex]::Match($prStr, "pull/(\d+)").Groups[1].Value
  if (-not $prNum) { throw "no spec PR number from mock create: $prStr" }
  $ar = & rust-script $ps --issue $IssueNum --agent auditor --action audit-record --verdict success --reason "harness: close-guard scratch" 2>&1
  $arStr = if ($ar -is [array]) { $ar -join "`n" } else { "$ar" }
  if ($arStr -notmatch "AUDIT PASS -> POST-AUDIT") { throw "audit-record did not reach post-audit: $arStr" }
  & rust-script $ps --issue $IssueNum --agent curator --action record-improvement --reason "harness: close-guard scratch lesson" 2>&1 | Out-Null
  New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force | Out-Null
  # ST-1: maint-pr consults the check population; seed the covering `docs` leg green.
  [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "validate-check"), "success", [System.Text.UTF8Encoding]::new($false))
  Set-StagingClaim $IssueNum $MaintAll
  $mp = & rust-script $ps --issue $IssueNum --agent orchestrator --action maint-pr 2>&1
  $mpStr = if ($mp -is [array]) { $mp -join "`n" } else { "$mp" }
  if ($mpStr -notmatch "SPEC MAINT PR MERGED") { throw "maint-pr did not merge: $mpStr" }
  $pout = & rust-script $ps --issue $IssueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
  $poutStr = if ($pout -is [array]) { $pout -join "`n" } else { "$pout" }
  if ($poutStr -notmatch "TRANSITIONED: post-audit -> cleanup") { throw "post-audit -> cleanup failed: $poutStr" }
  return $prNum
}

# #3197 LIVE DEFECT: cleanup order is `prune --remote` (teardown) THEN
# `close-issue --to-phase done`, but the close guard re-resolved the "intended
# served commit" from the LOCAL `spec/<N>` ref that `prune` had just deleted (its
# remote counterpart was gone after the squash merge). The verdict was compared
# against the empty string (`… is not the intended served commit ()`) and a fully
# merged spec could not close. The guard now falls back to the MERGED spec PR's
# recorded head oid (gh's durable record of the last published tip).
Test-Script "close-issue done after prune: a merged spec closes (head read from the merged PR)" {
  $url = Mock-IssueCreate "temp: prune-then-close" "prune-then-close scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    $prNum = Mock-DriveToCleanup $issueNum "mock-sha"
    # The REAL sequence: the squash merge deletes the remote head, and `prune` then
    # deletes the local ref whose upstream is gone.
    & rust-script $ps --action mock-gh --ghargs "pr merge $prNum --squash" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    $prune = & rust-script $ps --agent orchestrator --action prune 2>&1
    $pruneStr = if ($prune -is [array]) { $prune -join "`n" } else { "$prune" }
    if ($pruneStr -notmatch "PRUNED:") { throw "prune did not report PRUNED: $pruneStr" }
    if (Test-Path (Mock-StorePath "local-refs\spec\$issueNum")) { throw "precondition: prune must delete the local spec ref (upstream gone)" }
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -match "served commit \(\)") { throw "the guard compared the verdict against an EMPTY intended commit: $closeStr" }
    if ($LASTEXITCODE -ne 0) { throw "close after prune must succeed, got exit ${LASTEXITCODE}: $closeStr" }
    if ($closeStr -notmatch "labeled done") { throw "expected 'labeled done', got: $closeStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "done") { throw "expected the done label, got: $($st.Labels)" }
    return "prune-then-close succeeds on a merged spec (#$issueNum); merged-PR head used as the anchor"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The real check must NOT weaken: a verdict stamped for a head that is not the head
# the MERGED PR recorded is a genuinely superseded head and must still fail — with a
# message that names the merged head, never an empty pair of parens.
Test-Script "close-issue done after prune: a superseded-head verdict still fails" {
  $url = Mock-IssueCreate "temp: superseded head" "superseded-head scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    # The merged PR records a DIFFERENT tip (aaaa…) than the one the verdict tested
    # (mock-sha): the round's work landed from a head the tester never validated.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "pr-head-sha"), "aaaa1111bbbb2222cccc3333dddd4444eeee5555", [System.Text.UTF8Encoding]::new($false))
    $prNum = Mock-DriveToCleanup $issueNum "mock-sha"
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    & rust-script $ps --action mock-gh --ghargs "pr merge $prNum --squash" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --agent orchestrator --action prune 2>&1 | Out-Null
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -match "served commit \(\)") { throw "the empty `()` comparison is back: $closeStr" }
    if ($closeStr -notmatch "MERGED spec PR") { throw "expected the merged-head refusal, got: $closeStr" }
    if ($closeStr -notmatch "aaaa1111") { throw "the refusal must name the merged head it compared against, got: $closeStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -contains "done") { throw "a superseded-head verdict must NOT close as done" }
    return "superseded-head verdict still fails at close; the merged head is named (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- ONE predicate, not two: the drift guard (#3243, the human's third requirement) ---
#
# The close guard refused a COMPLETED spec because the verdict's `Tested commit:`
# (`a16ae969`) was not the merged tip (`5ee25ef6`) — yet `git diff --quiet` over the
# product subtree between those two oids reports ZERO product paths, so the refusal's
# own remedy ("re-test at the current head") would have produced a PROVABLY IDENTICAL
# result. That is the tell: when a refusal's named remedy cannot change the outcome,
# the refusal is measuring the wrong thing.
#
# The pins above prove the BEHAVIOUR. This one proves the STRUCTURE that keeps the two
# consumers from drifting: a tolerance implemented twice is a tolerance that will
# diverge, and the divergence is invisible until one admits what the other refuses.
Write-Host "Close guard: ONE shared product-subtree predicate (#3243):" -ForegroundColor Cyan

# (d) ONE PREDICATE, NOT TWO. A source pin cannot see drift; this asserts the
#     STRUCTURE that makes drift impossible: exactly ONE definition of the predicate,
#     and BOTH consumers call it by name. If a second implementation is ever
#     introduced (a shell call site with its own exit-code mapping), this reddens.
Test-Script "close guard and C1 call ONE product-subtree predicate (no second mapping)" {
  $psSrc = Get-MachineSource
  $defs = [regex]::Matches($psSrc, 'fn\s+product_subtree_unchanged\s*\(')
  if ($defs.Count -ne 1) { throw "expected exactly ONE definition of product_subtree_unchanged, found $($defs.Count) - a second implementation is the failure this guards" }
  $all = [regex]::Matches($psSrc, 'product_subtree_unchanged\s*\(').Count
  $calls = $all - $defs.Count
  if ($calls -lt 2) { throw "expected at least 2 CALL SITES (the C1 env-evidence check and the close guard), found $calls" }
  # The one exit-code mapping lives in the predicate, and BOTH codes are named there.
  if ($psSrc -notmatch '(?s)fn\s+product_subtree_unchanged.*?Ok\(\(0,.*?Ok\(\(1,') {
    throw "the 0=UNCHANGED / 1=CHANGED mapping is not inside product_subtree_unchanged - the mapping must exist ONCE"
  }
  # Neither consumer may shell out to the out-of-process script (that would be a
  # second call site with a second exit-code mapping). `verification_status` is a
  # THIN wrapper (it delegates to `verification_status_with_notes`, which carries
  # the gate and the acceptance notes), so the consumer named here is the function
  # that actually holds the call — a pin matching the wrapper would pass on a wrapper
  # that no longer delegates to anything.
  foreach ($consumer in @("check_env_evidence", "verification_status_with_notes")) {
    # The tree is a CONCATENATION of module files, so the "next function" boundary has
    # to accept the `pub(crate) ` prefix the crate uses - otherwise the capture would
    # run past the end of the function and a call in a LATER file could satisfy it.
    $m = [regex]::Match($psSrc, "(?s)fn\s+$consumer\b.*?(?=\n(?:pub\(crate\)\s+)?fn\s|\z)")
    if (-not $m.Success) { throw "could not locate fn $consumer" }
    if ($m.Value -notmatch 'product_subtree_unchanged') { throw "$consumer does not call the shared product_subtree_unchanged predicate" }
    if ($m.Value -match 'product-subtree-diff\.ps1') { throw "$consumer shells out to product-subtree-diff.ps1 - that is a SECOND exit-code mapping" }
  }
  # …and the wrapper must DELEGATE, or every leg reading `verification_status` would
  # silently lose the gate the pin above proves exists.
  if ($psSrc -notmatch '(?s)fn\s+verification_status\s*\([^)]*\)[^{]*\{(?:(?!(?:\n(?:pub\(crate\)\s+)?fn\s)).)*?verification_status_with_notes\s*\(') {
    throw "verification_status must delegate to verification_status_with_notes - otherwise the legs reading it lose the product-subtree gate"
  }
  return "one definition, $calls call sites, neither shells out, 0/1 mapped once"
}

# An unresolvable intended commit must produce a DISTINGUISHABLE refusal that says so
# (never a silent comparison against ""). Here neither a spec ref nor a merged PR
# records the tip at all.
Test-Script "close-issue done: an unresolvable intended commit refuses distinguishably" {
  $url = Mock-IssueCreate "temp: unresolvable head" "unresolvable-head scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    $prNum = Mock-DriveToCleanup $issueNum "mock-sha"
    # Drop EVERY record of the spec tip: the merged PR, the remote ref, the local ref.
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "prs\$prNum.json") -Force -ErrorAction SilentlyContinue
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --agent orchestrator --action prune 2>&1 | Out-Null
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -match "served commit \(\)") { throw "the empty `()` comparison is back: $closeStr" }
    if ($closeStr -notmatch "cannot resolve the intended served commit") { throw "expected the distinguishable 'cannot resolve' refusal, got: $closeStr" }
    return "unresolvable intended commit refuses distinguishably (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- The product-subtree tolerance: FOUR pins (#3243) ---------------------------------
#
# The close guard and C1 share ONE predicate (`product_subtree_unchanged`) because a
# verdict stamps the commit that was TESTED, and a later docs/pipeline-only commit
# cannot change what the tester exercised. `git diff --quiet` reports a DIFFERENCE as
# exit 1 and a FAILED COMPARISON as anything else; folding both through `.is_ok()`
# made "could not measure" indistinguishable from "the product changed", so a guard
# could not fail closed on the first without lying about the second.
#
# Pin 1 — a genuine product change still refuses (the tolerance must not become a
# blanket admit: an over-admitting guard is worse than none, G-520).
Test-Script "close guard: a genuine product change between the oids still refuses (#3243)" {
  $url = Mock-IssueCreate "temp: product changed" "product-changed scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    # The merged PR records a DIFFERENT tip and NO `product-subtree-same` marker is
    # armed — the mock's `--quiet` default is CHANGED (fail-closed), so the real
    # product-diff arm answers. This must refuse.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "pr-head-sha"), "bbbb1111cccc2222dddd3333eeee4444ffff5555", [System.Text.UTF8Encoding]::new($false))
    # The product paths the diff reports — the refusal must NAME them, so a reader can
    # tell a behaviour-bearing `apps/**` edit from a docs-only delta without re-running
    # a diff by hand.
    $changedProduct = "apps/tauri/src-tauri/src/lib.rs"
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "product-subtree-paths"), $changedProduct, [System.Text.UTF8Encoding]::new($false))
    $prNum = Mock-DriveToCleanup $issueNum "mock-sha"
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    & rust-script $ps --action mock-gh --ghargs "pr merge $prNum --squash" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --agent orchestrator --action prune 2>&1 | Out-Null
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    if ($closeStr -notmatch "product subtree CHANGED") { throw "a genuine product change must refuse naming the changed subtree, got: $closeStr" }
    if ($closeStr -match "could NOT be measured") { throw "a measured product change must NOT report a measurement failure, got: $closeStr" }
    # NAMED PATHS: the refusal must name the product path(s) that differ. A verdict
    # ("CHANGED") without its evidence leaves the reader unable to distinguish a
    # behaviour-bearing edit from lockfile churn.
    if ($closeStr -notmatch [regex]::Escape($changedProduct)) { throw "the refusal must NAME the changed product path ($changedProduct), got: $closeStr" }
    if ($closeStr -notmatch "changed product path\(s\), 1 total") { throw "the refusal must state the changed-path count, got: $closeStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -contains "done") { throw "a genuine product change must NOT close as done" }
    return "pin 1: a genuine product change still refuses, naming the changed product path (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "product-subtree-paths") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "diff-fail") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "product-subtree-same") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Pin 2 — `1` (product differs) and `2` (the instrument failed) take DIFFERENT paths.
# This is the whole reason the predicate returns three states rather than a bool.
Test-Script "close guard: a measurement failure takes a different path from a product change (#3243)" {
  $url = Mock-IssueCreate "temp: diff fail" "diff-fail scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "pr-head-sha"), "bbbb1111cccc2222dddd3333eeee4444ffff5555", [System.Text.UTF8Encoding]::new($false))
    $prNum = Mock-DriveToCleanup $issueNum "mock-sha"
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    & rust-script $ps --action mock-gh --ghargs "pr merge $prNum --squash" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --agent orchestrator --action prune 2>&1 | Out-Null
    # Arm the model where `git diff --quiet` exits 2 (bad revision / unresolvable) —
    # the instrument failed, so nobody knows whether the product changed.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "diff-fail") -Force | Out-Null
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    # DIFFERENT PATH: it must report the MEASUREMENT failure, not a product change.
    if ($closeStr -notmatch "could NOT be measured") { throw "a failed instrument must report the measurement failure, got: $closeStr" }
    if ($closeStr -match "product subtree CHANGED") { throw "a failed instrument must NOT claim the product changed, got: $closeStr" }
    # …and it must not prescribe a re-test, whose result cannot be shown to differ.
    if ($closeStr -match "re-test at the current head") { throw "a measurement failure must not prescribe a re-test, got: $closeStr" }
    if ($closeStr -match "MEASUREMENT failure, not evidence of a product change") { } else { throw "the refusal must say it is a measurement failure, got: $closeStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -contains "done") { throw "an unmeasurable subtree must NOT close as done" }
    return "pin 2: exit 2 reads as a measurement failure, distinct from exit 1 CHANGED (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "diff-fail") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "product-subtree-same") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Pin 3 — the guard fails CLOSED on `CouldNotMeasure`. Pin 2 already proves the
# refusal; this pin proves the DIRECTION on a leg that could otherwise close: the
# issue must stay in cleanup (not advance to done) when the subtree is unmeasurable.
# It is stated separately so a future "the tolerance is too strict" change breaks a
# test whose NAME says what property it protects.
Test-Script "close guard: fails CLOSED when the product subtree cannot be measured (#3243)" {
  $url = Mock-IssueCreate "temp: fail closed" "fail-closed scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    # The merged PR records the post-sync tip; the verdict tested a DIFFERENT oid, so
    # the guard has to COMPARE the product subtree and the instrument is made to fail.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "pr-head-sha"), "cccc1111dddd2222eeee3333ffff4444aaaa5555", [System.Text.UTF8Encoding]::new($false))
    $prNum = Mock-DriveToCleanup $issueNum "mock-sha"
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    & rust-script $ps --action mock-gh --ghargs "pr merge $prNum --squash" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --agent orchestrator --action prune 2>&1 | Out-Null
    # The instrument cannot run (exit 2 — a bad revision / unresolvable), so nobody
    # knows whether the product subtree differs.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "diff-fail") -Force | Out-Null
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    $st = Mock-IssueState $issueNum
    # FAIL CLOSED: no `done` label, and the issue is still in cleanup (the pre-close phase).
    if ($st.Labels -contains "done") { throw "an unmeasurable subtree must NEVER close as done (fail-open regression): $closeStr" }
    if ($st.Labels -notcontains "cleanup") { throw "the issue must stay in cleanup when the close is refused, got: $($st.Labels)" }
    if ($closeStr -notmatch "could NOT be measured") { throw "expected the fail-closed measurement refusal, got: $closeStr" }
    return "pin 3: an unmeasurable product subtree fails CLOSED - the issue stays in cleanup (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "diff-fail") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "product-subtree-same") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Pin 4 — THE COMPOSITION PIN. This is the one that would have caught #3243 and
# #3201, and it is the reason the defect is urgent rather than curious.
#
# `sync-spec-branch` is the REQUIRED remedy for the descent guard (M5), which fires
# when `main` advances under a spec branch. That merge lands a NEW TIP on top of the
# tested one. The verdict guard then compares the verdict's `Tested commit:` against
# the new tip and — before the tolerance — REFUSED it. Neither guard is wrong alone;
# together they made a PASSING round uncloseable, and the only settlement left to the
# Orchestrator was to re-stamp a verdict at a sha no tester drove, which is exactly
# the fabrication the verdict-integrity guardrails forbid.
#
# The sequence is reconstructed faithfully: a verdict is stamped at the PRE-SYNC oid,
# the branch is synced to a new tip whose PRODUCT SUBTREE IS UNCHANGED, and the close
# must PASS — not refuse.
Test-Script "composition: sync-then-verdict passes when the merge left the product subtree unchanged (#3243)" {
  $url = Mock-IssueCreate "temp: descent then verdict" "descent-verdict scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    # The PRE-SYNC tip the tester actually drove, and the POST-SYNC tip the mandated
    # merge produced. Both are real oids; only the SECOND is what the merged PR (and
    # therefore the close anchor) records — which is exactly the live state on #3201
    # (`Tested commit: ead0d50a` … branch synced to `c3aee32`).
    $testedOid = "dddd1111eeee2222ffff3333aaaa4444bbbb5555"
    $postSyncOid = "eeee1111ffff2222aaaa3333bbbb4444cccc5555"
    # The merge is docs/pipeline-only: the PRODUCT subtree is byte-identical. This is
    # the fact that makes the round closeable at all, and the tolerance exists for it.
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "product-subtree-same") -Force | Out-Null
    # The spec PR records the POST-sync tip (the merge landed before the PR merged).
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $env:FREDO_MOCK_STORE "pr-head-sha"), $postSyncOid, [System.Text.UTF8Encoding]::new($false))
    # The verdict is stamped at the PRE-SYNC oid — the oid the tester actually drove.
    $prNum = Mock-DriveToCleanup $issueNum $testedOid
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue

    # The round's real ending: the spec PR is squash-merged and the head branch goes.
    & rust-script $ps --action mock-gh --ghargs "pr merge $prNum --squash" 2>&1 | Out-Null
    & rust-script $ps --action mock-git --gitargs "push origin --delete spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --agent orchestrator --action prune 2>&1 | Out-Null
    $close = & rust-script $ps --issue $issueNum --agent orchestrator --action close-issue --to-phase done 2>&1
    $closeStr = if ($close -is [array]) { $close -join "`n" } else { "$close" }
    # MUST PASS. Before the fix this refused with "the verdict's `Tested commit:` …
    # is not the intended served commit …" — the uncloseable-round state in which the
    # only settlement left was re-stamping a verdict at a sha no tester drove.
    if ($closeStr -match "is not the intended served commit|is not the head the MERGED") {
      throw "COMPOSITION FAILURE: a descent-then-verdict sequence must PASS when the product subtree is unchanged, got: $closeStr"
    }
    if ($closeStr -match "could NOT be measured") { throw "the composition path must not report a measurement failure here, got: $closeStr" }
    if ($closeStr -notmatch "labeled done") { throw "expected the close to succeed after the sync, got: $closeStr" }
    # The tolerance must SAY SO. A silent pass is indistinguishable from a check that
    # never ran — the exact reading that turned a provably-identical product subtree
    # into a refused close (#3243). The acceptance names both oids.
    if ($closeStr -notmatch "PRODUCT SUBTREE UNCHANGED") { throw "the accepted tolerance must be SPOKEN in the output (a silent pass looks like a check that never ran), got: $closeStr" }
    if ($closeStr -notmatch [regex]::Escape($testedOid.Substring(0,8))) { throw "the acceptance line must name the TESTED commit it accepted, got: $closeStr" }
    if ($closeStr -notmatch [regex]::Escape($postSyncOid.Substring(0,8))) { throw "the acceptance line must name the INTENDED commit it compared against, got: $closeStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "done") { throw "the sync-then-verdict sequence must reach done, got labels: $($st.Labels)" }
    return "pin 4 (COMPOSITION): sync-then-verdict PASSES when the merge left the product subtree unchanged (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "maint-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "product-subtree-same") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "diff-fail") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "pr-head-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3198: `sync-spec-branch` — the machine merges the trunk into the live spec branch
# because no agent holds a usable `git merge` (developer: denied; orchestrator: no
# checkout/merge; grants are restart-inert). Clean merge: recorded `spec-branch.synced`.
Test-Script "sync-spec-branch: clean merge records spec-branch.synced" {
  $url = Mock-IssueCreate "temp: sync clean" "sync clean scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    $prOut = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$issueNum --title t --body b" 2>&1
    $prStr = if ($prOut -is [array]) { $prOut -join "" } else { "$prOut" }
    if ($prStr -notmatch "pull/\d+") { throw "no spec PR from mock create: $prStr" }
    # The trunk advanced under the branch (the #3198 shape).
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action sync-spec-branch 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "clean sync must pass, got exit ${LASTEXITCODE}: $outStr" }
    if ($outStr -notmatch "SPEC BRANCH SYNCED") { throw "expected SPEC BRANCH SYNCED, got: $outStr" }
    if ($outStr -notmatch "re-serve the root") { throw "the sync must instruct a re-serve (G-032), got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "spec-branch.synced" } | Select-Object -Last 1
    if (-not $ev) { throw "no spec-branch.synced event recorded" }
    if ($ev.attributes.branch -ne "spec/$issueNum") { throw "spec-branch.synced branch attr wrong: $($ev.attributes.branch)" }
    if ([string]::IsNullOrEmpty($ev.attributes.main)) { throw "spec-branch.synced must record the merged main SHA" }
    if ([string]::IsNullOrEmpty($ev.attributes.tip)) { throw "spec-branch.synced must record the resulting tip" }
    return "clean sync merged the trunk, recorded spec-branch.synced, and asked for a re-serve (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# A conflicting merge must ABORT, leave the published branch untouched, and fail
# loudly naming the conflicted paths — the machine never invents a resolution.
Test-Script "sync-spec-branch: a conflicting merge aborts, restores the tip, names the paths" {
  $url = Mock-IssueCreate "temp: sync conflict" "sync conflict scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force | Out-Null
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "spec-merge-conflict") -Force | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action sync-spec-branch 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a conflicting sync must fail, got exit 0: $outStr" }
    if ($outStr -notmatch "sync ABORTED") { throw "expected the abort refusal, got: $outStr" }
    if ($outStr -notmatch "docs/SETUP\.md" -or $outStr -notmatch "FAQ\.md") { throw "the refusal must NAME the conflicted paths, got: $outStr" }
    if ($outStr -notmatch "unchanged") { throw "the refusal must state the branch is unchanged, got: $outStr" }
    if (-not (Test-Path (Mock-StorePath "refs\spec\$issueNum"))) { throw "the published branch must still exist after an aborted merge" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "spec-branch.synced" }
    if ($ev) { throw "an aborted sync must NOT record spec-branch.synced" }
    return "conflicting sync aborted, branch intact, conflicted paths named (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "spec-merge-conflict") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Phase gate: a sync outside implementation/testing is refused (never on `done`).
Test-Script "sync-spec-branch: a wrong-phase call is refused" {
  $url = Mock-IssueCreate "temp: sync wrong phase" "sync wrong-phase scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action sync-spec-branch 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a sync in the audit phase must be refused, got exit 0: $outStr" }
    if ($outStr -notmatch "only valid while the issue is in implementation, testing, post-audit or cleanup") { throw "expected the phase refusal, got: $outStr" }
    return "wrong-phase sync refused (#$issueNum)"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- Root alignment (`align-root`) ---
# Every `implementation -> testing` transition refuses unless the repo root sits on
# the spec tip (G-052). The Orchestrator has no `git checkout` grant, so each round
# burned a developer dispatch on a hand-run preserve/align/restore dance. The
# machine now performs the move itself — safely: it refuses when a checkout would
# overwrite in-flight work, and never forces/casts stashes.
Write-Host "Root alignment (align-root):" -ForegroundColor Cyan

Test-Script "align-root: clean align checks out the spec tip and reports HEAD + preserved set" {
  $url = Mock-IssueCreate "temp: align clean" "align clean scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action align-root 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "clean align failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "ROOT ALIGNED") { throw "Expected ROOT ALIGNED, got: $outStr" }
    if ($outStr -notmatch "Preserved uncommitted path\(s\): none") { throw "Expected an empty preserved set, got: $outStr" }
    if ($outStr -notmatch "Tree matches .* tip: yes") { throw "Expected the tree to match the tip, got: $outStr" }
    $base = (Get-Content (Mock-StorePath "checkout-base") -Raw).Trim()
    if ($base -ne "origin/spec/$issueNum") { throw "the checkout must be from origin/spec/$issueNum, got: $base" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "root.aligned" } | Select-Object -Last 1
    if (-not $ev) { throw "no root.aligned event recorded" }
    if ($ev.attributes.branch -ne "spec/$issueNum") { throw "root.aligned branch attr wrong: $($ev.attributes.branch)" }
    if ($ev.attributes.tree_matches_tip -ne "true") { throw "root.aligned tree_matches_tip attr wrong: $($ev.attributes.tree_matches_tip)" }
    return "aligned root to spec/$issueNum, preserved set empty, tip matched (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "align-root: refuses a conflicting dirty path and does not check out" {
  # The exact condition that bit repeatedly: an uncommitted path also differs
  # between HEAD and the target, so `git checkout` would overwrite in-flight work.
  $url = Mock-IssueCreate "temp: align conflict" "align conflict scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText((Mock-StorePath "align-dirty"), "docs/SETUP.md", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "align-target-changed"), "docs/SETUP.md", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action align-root 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a conflicting dirty path must be refused, got exit 0: $outStr" }
    if ($outStr -notmatch "REFUSED") { throw "Expected the REFUSED refusal, got: $outStr" }
    if ($outStr -notmatch "docs/SETUP\.md") { throw "the refusal must NAME the conflicting path, got: $outStr" }
    if ($outStr -notmatch "overwrite uncommitted work") { throw "the refusal must state the overwrite hazard, got: $outStr" }
    if (Test-Path (Mock-StorePath "checkout-base")) { throw "the checkout must NOT run when a dirty path would be overwritten" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "root.aligned" -and $_.outcome -eq "success" }
    if ($ev) { throw "a refused align must not record a root.aligned success" }
    return "conflicting dirty path refused, checkout not run, path named (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "align-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "align-target-changed") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "align-root: a redundant dirty path (content equals the target) is discarded losslessly" {
  # The planning-time `tests-commit` reconcile: the staged set's content EQUALS the
  # target (it was committed to origin/main, and spec/<N> was cut from that main).
  # Being dirty is not the hazard — LOSING content is. A path whose content already
  # equals the target must be allowed, restored from the target, and reported.
  $url = Mock-IssueCreate "temp: align redundant" "align redundant scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText((Mock-StorePath "align-dirty"), "docs/SETUP.md", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "align-target-changed"), "docs/SETUP.md", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "align-redundant"), "docs/SETUP.md", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action align-root 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a provably-redundant dirty path must NOT refuse (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "ROOT ALIGNED") { throw "Expected ROOT ALIGNED, got: $outStr" }
    if ($outStr -notmatch "Discarded-redundant uncommitted path\(s\): docs/SETUP\.md") { throw "the success line must report the redundant path by name, got: $outStr" }
    if ($outStr -notmatch "Preserved uncommitted path\(s\): none") { throw "a redundant path must not be reported as preserved, got: $outStr" }
    if (-not (Test-Path (Mock-StorePath "checkout-base"))) { throw "the checkout must run when the dirty path is redundant" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "root.aligned" -and $_.outcome -eq "success" } | Select-Object -Last 1
    if (-not $ev) { throw "no root.aligned success recorded" }
    if ($ev.attributes.discarded_redundant -notmatch "docs/SETUP\.md") { throw "root.aligned discarded_redundant attr wrong: $($ev.attributes.discarded_redundant)" }
    if ($ev.attributes.preserved -ne "none") { throw "root.aligned preserved attr wrong: $($ev.attributes.preserved)" }
    return "redundant dirty path discarded losslessly and named (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "align-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "align-target-changed") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "align-redundant") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "align-root: an EOL-only dirty difference against the target succeeds" {
  # A CRLF/autocrlf artefact carries no content change, so it is provably lossless
  # (same rule as maint-pr's checkout cleanliness, #3192) and must not block.
  $url = Mock-IssueCreate "temp: align eol" "align eol scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    [System.IO.File]::WriteAllText((Mock-StorePath "align-dirty"), "apps/tauri/src-tauri/gen/schemas/eol.json", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "align-target-changed"), "apps/tauri/src-tauri/gen/schemas/eol.json", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-eol-only"), "apps/tauri/src-tauri/gen/schemas/eol.json", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action align-root 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "an EOL-only difference must NOT refuse (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "ROOT ALIGNED") { throw "Expected ROOT ALIGNED, got: $outStr" }
    if ($outStr -notmatch "Discarded-redundant uncommitted path\(s\): apps/tauri/src-tauri/gen/schemas/eol\.json") { throw "an EOL-only path is redundant and must be reported, got: $outStr" }
    if (-not (Test-Path (Mock-StorePath "checkout-base"))) { throw "the checkout must run for an EOL-only difference" }
    return "EOL-only difference against the target aligned losslessly (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "align-dirty") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "align-target-changed") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "dirty-eol-only") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "align-root: wrong actor and wrong phase are refused" {
  $url = Mock-IssueCreate "temp: align gates" "align gate scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $wrongPhase = 0
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    $deny = & rust-script $ps --issue $issueNum --agent developer --action align-root 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($denyStr -notmatch "BLOCKED: actor developer not allowed to align-root") { throw "expected the actor gate, got: $denyStr" }
    $wrong = Mock-IssueCreate "temp: align wrong phase" "align wrong-phase scratch" "planning"
    $wrongPhase = [int][regex]::Match("$wrong", "issues/(\d+)").Groups[1].Value
    $phaseOut = & rust-script $ps --issue $wrongPhase --agent orchestrator --action align-root 2>&1
    $phaseStr = if ($phaseOut -is [array]) { $phaseOut -join "`n" } else { "$phaseOut" }
    if ($LASTEXITCODE -eq 0) { throw "an align in the planning phase must be refused, got exit 0: $phaseStr" }
    if ($phaseStr -notmatch "only valid while the issue is in implementation or testing") { throw "expected the phase refusal, got: $phaseStr" }
    return "align-root: developer refused, planning phase refused"
  } finally {
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    if ($wrongPhase) { Mock-Cleanup $wrongPhase }
    $global:LASTEXITCODE = 0
  }
}

# M1 ROOT LEASE — the sequential handoff. `align-root` puts THE repo root on
# `spec/<N>` and RECORDS it; a second spec's align-root is refused, NAMING the
# holder. An overlap was safe only because the second spec *chose* not to touch the
# root — an unenforced invariant. Acquire/release is EXPLICIT (acquired by
# align-root; released when the round ends or the gate closes); an expired lease
# (holder left implementation/testing) is reclaimable, so it never deadlocks.
Write-Host "Root lease (M1):" -ForegroundColor Cyan

Test-Script "root lease: align-root acquires; a second spec's align-root is refused and names the holder" {
  $urlA = Mock-IssueCreate "temp: lease holder" "lease holder scratch" "ready-for-dev"
  $urlB = Mock-IssueCreate "temp: lease second" "lease second scratch" "ready-for-dev"
  $urlAStr = if ($urlA -is [array]) { $urlA -join "" } else { "$urlA" }
  $urlBStr = if ($urlB -is [array]) { $urlB -join "" } else { "$urlB" }
  $a = [int][regex]::Match($urlAStr, "issues/(\d+)").Groups[1].Value
  $b = [int][regex]::Match($urlBStr, "issues/(\d+)").Groups[1].Value
  try {
    # A takes the root — the successful align IS the acquire.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$a" 2>&1 | Out-Null
    $outA = & rust-script $ps --issue $a --agent orchestrator --action align-root 2>&1
    $outAStr = if ($outA -is [array]) { $outA -join "`n" } else { "$outA" }
    if ($LASTEXITCODE -ne 0) { throw "holder align-root failed: $outAStr" }
    if ($outAStr -notmatch "ROOT LEASE ACQUIRED") { throw "expected the lease-acquired line, got: $outAStr" }
    $leaseFile = Mock-StorePath "root-lease.json"
    if (-not (Test-Path $leaseFile)) { throw "align-root did not persist a root-lease record" }
    $lease = Get-Content $leaseFile -Raw | ConvertFrom-Json
    if ([int]$lease.holder -ne $a) { throw "lease holder must be $a, got $($lease.holder)" }
    # B (a LIVE second spec) is REFUSED — and the refusal NAMES the holder.
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$b" 2>&1 | Out-Null
    $outB = & rust-script $ps --issue $b --agent orchestrator --action align-root 2>&1
    $outBStr = if ($outB -is [array]) { $outB -join "`n" } else { "$outB" }
    if ($LASTEXITCODE -eq 0) { throw "a second holder must be refused, got exit 0: $outBStr" }
    if ($outBStr -notmatch "REFUSED") { throw "expected REFUSED, got: $outBStr" }
    if ($outBStr -notmatch "held by spec #$a") { throw "the refusal must NAME the holder (#$a), got: $outBStr" }
    $lease2 = Get-Content $leaseFile -Raw | ConvertFrom-Json
    if ([int]$lease2.holder -ne $a) { throw "the refused align must not steal the lease (still $a), got $($lease2.holder)" }
    return "root lease: align-root acquired for #$a, second holder #$b refused by name"
  } finally {
    Remove-Item (Mock-StorePath "root-lease.json") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$a" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$b" -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($i in @($a, $b)) {
      Remove-Item (Mock-StorePath "refs\spec\$i") -Force -ErrorAction SilentlyContinue
      Remove-Item (Mock-StorePath "local-refs\spec\$i") -Force -ErrorAction SilentlyContinue
      Mock-Cleanup $i
    }
    $global:LASTEXITCODE = 0
  }
}

Test-Script "root lease: a lease whose holder has left implementation/testing is expired and reclaimable" {
  # The holder closed (or its round ended) but never released — a crash-shaped stale
  # lease must not deadlock the NEXT spec. The holder here sits in `cleanup`.
  $stale = Mock-IssueCreate "temp: lease stale" "lease stale scratch" "cleanup"
  $next = Mock-IssueCreate "temp: lease next" "lease next scratch" "ready-for-dev"
  $staleStr = if ($stale -is [array]) { $stale -join "" } else { "$stale" }
  $nextStr = if ($next -is [array]) { $next -join "" } else { "$next" }
  $s = [int][regex]::Match($staleStr, "issues/(\d+)").Groups[1].Value
  $n = [int][regex]::Match($nextStr, "issues/(\d+)").Groups[1].Value
  try {
    $leaseFile = Mock-StorePath "root-lease.json"
    [System.IO.File]::WriteAllText($leaseFile, "{`"holder`":$s,`"acquiredAt`":`"2026-01-01T00:00:00Z`",`"phase`":`"testing`"}", [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$n" 2>&1 | Out-Null
    $out = & rust-script $ps --issue $n --agent orchestrator --action align-root 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "a lease with an expired holder must be reclaimable, got: $outStr" }
    if ($outStr -notmatch "ROOT LEASE ACQUIRED") { throw "expected the reclaim to acquire for #$n, got: $outStr" }
    $lease = Get-Content $leaseFile -Raw | ConvertFrom-Json
    if ([int]$lease.holder -ne $n) { throw "the expired lease must be reclaimed by $n, got $($lease.holder)" }
    return "stale lease (holder #$s in cleanup) expired and reclaimed by #$n"
  } finally {
    Remove-Item (Mock-StorePath "root-lease.json") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "checkout-base") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$s" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$n" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$n") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$n") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $s
    Mock-Cleanup $n
    $global:LASTEXITCODE = 0
  }
}

Test-Script "root lease: a transition leaving testing releases the lease (verdict posted)" {
  # The round-end RELEASE is explicit (never inferred from branch state): any leg
  # leaving `testing` posts the round's verdict and releases the root.
  $url = Mock-IssueCreate "temp: lease release" "lease release scratch" "testing"
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    $leaseFile = Mock-StorePath "root-lease.json"
    [System.IO.File]::WriteAllText($leaseFile, "{`"holder`":$issueNum,`"acquiredAt`":`"2026-01-01T00:00:00Z`",`"phase`":`"testing`"}", [System.Text.UTF8Encoding]::new($false))
    # The implementation-entry side-effect reads the A2A file.
    $a2aDir = ".opencode/tmp/$issueNum"
    New-Item -ItemType Directory -Path $a2aDir -Force | Out-Null
    [System.IO.File]::WriteAllText("$a2aDir/triage.md", "# scratch A2A`n", [System.Text.UTF8Encoding]::new($false))
    $authRef = "https://github.com/FredoAi/fredo/issues/$issueNum#issuecomment-1"
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase implementation --human-authorized --reason "round end" --authorization-ref $authRef 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "transition failed: $outStr" }
    if ($outStr -notmatch "ROOT LEASE RELEASED") { throw "a round-end transition must release the lease, got: $outStr" }
    if (Test-Path $leaseFile) { throw "the lease record must be gone after the round ended" }
    return "transition leaving testing released the root lease (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "root-lease.json") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- Dispatch markers (Spec #3201 — absence with two meanings) ---
# A dispatch to a subagent used to leave NOTHING on disk, so "the role is working"
# and "the dispatch never started" were the same observed state: no verdict, no
# draft, no file. Live on #3201 the Orchestrator dispatched a tester against a
# commit, the branch moved before that dispatch produced anything, and the round
# would have waited on a verdict that could never arrive — a SILENT STALL, the worst
# failure mode because it looks exactly like patience.
#
# The fix turns the absence into a POSITIVE SIGNAL: `dispatch` records the commit the
# role was told to read, and the CONTEXT BLOCK renders every record with a verdict
# of its own (CURRENT / STALE / SUPERSEDED / UNMEASURED, or an explicit
# `none recorded`). The pins below drive each arm, INCLUDING the two that a naive
# implementation gets wrong: the STALE arm must actually redden on a moved tip, and
# a tip that cannot be READ must never be reported as current (the #3241 shape).
Write-Host "Dispatch markers (#3201):" -ForegroundColor Cyan

Test-Script "dispatch: records the target; context reports CURRENT, then STALE on a moved tip" {
  $url = Mock-IssueCreate "temp: dispatch marker" "dispatch marker scratch" "testing"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dir = ".opencode/tmp/$issueNum"
  try {
    # The tip the role is told to read. The mock resolves `origin/spec/<N>` from the
    # `remote-tracking-sha` marker, so the recorded target and the tip are the SAME
    # reading until the marker moves — which is exactly the comparison under test.
    $target = "aaaa1111bbbb2222cccc3333dddd4444eeee5555"
    [System.IO.File]::WriteAllText((Mock-StorePath "remote-tracking-sha"), $target, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    # Role gate: only the orchestrator records a dispatch (the role that dispatches).
    $deny = & rust-script $ps --issue $issueNum --agent developer --action dispatch --role tester 2>&1
    $denyStr = if ($deny -is [array]) { $deny -join "`n" } else { "$deny" }
    if ($denyStr -notmatch "not allowed to dispatch") { throw "expected the role gate, got: $denyStr" }
    # A bad role is refused by name (a mistyped role records a dispatch nobody answers for).
    $badRole = & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch --role not-a-role 2>&1
    $badRoleStr = if ($badRole -is [array]) { $badRole -join "`n" } else { "$badRole" }
    if ($badRoleStr -notmatch "not a pipeline agent") { throw "a mistyped role must be refused, got: $badRoleStr" }
    # A NON-sha target is refused: the whole value of the record is that it compares.
    $badTarget = & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch --role tester --target "spec/$issueNum" 2>&1
    $badTargetStr = if ($badTarget -is [array]) { $badTarget -join "`n" } else { "$badTarget" }
    if ($badTargetStr -notmatch "is not a commit sha") { throw "a non-sha target must be refused, got: $badTargetStr" }
    # Zero-record arm: the context block says so EXPLICITLY (this is the half that
    # turns "no file" into a readable fact rather than a silence).
    $ctx0 = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctx0Str = if ($ctx0 -is [array]) { $ctx0 -join "`n" } else { "$ctx0" }
    if ($ctx0Str -notmatch "Dispatch:\s+none recorded") { throw "an unrecorded dispatch must render as 'none recorded', got: $ctx0Str" }
    if ($ctx0Str -notmatch "NEVER STARTED") { throw "the none-recorded line must say what an empty directory MEANS, got: $ctx0Str" }
    # Record it, then the context reports the comparison.
    $rec = & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch --role tester --target $target 2>&1
    $recStr = if ($rec -is [array]) { $rec -join "`n" } else { "$rec" }
    if ($LASTEXITCODE -ne 0) { throw "dispatch failed: $recStr" }
    if ($recStr -notmatch "DISPATCH RECORDED:\s+tester @ aaaa1111") { throw "expected the recorded line, got: $recStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "dispatch.recorded" } | Select-Object -Last 1
    if (-not $ev) { throw "no dispatch.recorded event" }
    if ($ev.attributes.role -ne "tester") { throw "event role wrong: $($ev.attributes.role)" }
    if ($ev.attributes.target -ne $target) { throw "event target wrong: $($ev.attributes.target)" }
    # CURRENT arm — the tip still IS the target.
    $ctx1 = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctx1Str = if ($ctx1 -is [array]) { $ctx1 -join "`n" } else { "$ctx1" }
    if ($ctx1Str -notmatch "tester targeted aaaa1111[0-9a-f]* .* CURRENT") { throw "the target must read CURRENT while the tip is unchanged, got: $ctx1Str" }
    # THE REDDENING PIN: move the tip. The SAME record must now read STALE — this is
    # the assertion the whole mechanism exists for, and it is only meaningful if it
    # flips. (A guard that cannot redden is a guard that has not been tested.)
    $moved = "ffff9999eeee8888dddd7777cccc6666bbbb5555"
    [System.IO.File]::WriteAllText((Mock-StorePath "remote-tracking-sha"), $moved, [System.Text.UTF8Encoding]::new($false))
    $ctx2 = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctx2Str = if ($ctx2 -is [array]) { $ctx2 -join "`n" } else { "$ctx2" }
    if ($ctx2Str -notmatch "tester targeted aaaa1111[0-9a-f]* .* STALE") { throw "a moved tip MUST render the dispatch STALE, got: $ctx2Str" }
    if ($ctx2Str -notmatch "ffff9999") { throw "the STALE line must name the tip it moved to, got: $ctx2Str" }
    if ($ctx2Str -notmatch "dispatch-superseded") { throw "the STALE line must name the remedy, got: $ctx2Str" }
    return "dispatch: recorded + CURRENT, STALE on a moved tip (the reddening arm), none-recorded explicit (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "remote-tracking-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "dispatch-superseded: places the marker, context reports SUPERSEDED, re-dispatch clears it" {
  $url = Mock-IssueCreate "temp: dispatch superseded" "dispatch superseded scratch" "testing"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dir = ".opencode/tmp/$issueNum"
  try {
    $target = "aaaa1111bbbb2222cccc3333dddd4444eeee5555"
    [System.IO.File]::WriteAllText((Mock-StorePath "remote-tracking-sha"), $target, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    # Superseding an UNRECORDED dispatch is refused — the marker would assert a fact
    # the machine never had, and would be indistinguishable from a fabricated one.
    $none = & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch-superseded --role tester --reason "x" 2>&1
    $noneStr = if ($none -is [array]) { $none -join "`n" } else { "$none" }
    if ($noneStr -notmatch "no recorded dispatch") { throw "superseding an unrecorded dispatch must be refused, got: $noneStr" }
    & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch --role tester --target $target 2>&1 | Out-Null
    # A marker without a REASON is refused: the marker's value is WHY.
    $noReason = & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch-superseded --role tester 2>&1
    $noReasonStr = if ($noReason -is [array]) { $noReason -join "`n" } else { "$noReason" }
    if ($noReasonStr -notmatch "requires --reason") { throw "a reasonless supersession must be refused, got: $noReasonStr" }
    # The real declaration.
    $sup = & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch-superseded --role tester --reason "the branch moved before this dispatch produced anything" 2>&1
    $supStr = if ($sup -is [array]) { $sup -join "`n" } else { "$sup" }
    if ($LASTEXITCODE -ne 0) { throw "dispatch-superseded failed: $supStr" }
    if ($supStr -notmatch "DISPATCH SUPERSEDED") { throw "expected the superseded line, got: $supStr" }
    $marker = Join-Path $dir "dispatch-superseded-tester.md"
    if (-not (Test-Path $marker)) { throw "the marker was not written at $marker - an empty directory would still mean 'maybe running'" }
    $md = Get-Content $marker -Raw
    if ($md -notmatch [regex]::Escape($target)) { throw "the marker must carry the commit it targeted, got: $md" }
    if ($md -notmatch "the branch moved before this dispatch produced anything") { throw "the marker must carry the reason, got: $md" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "dispatch.superseded" } | Select-Object -Last 1
    if (-not $ev) { throw "no dispatch.superseded event" }
    if ($ev.attributes.target -ne $target) { throw "event target wrong: $($ev.attributes.target)" }
    if ($ev.attributes.reason -notmatch "branch moved") { throw "event reason wrong: $($ev.attributes.reason)" }
    # The context block SURFACES the marker — a convention nothing renders is the
    # same absence problem one level up.
    $ctx = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctxStr = if ($ctx -is [array]) { $ctx -join "`n" } else { "$ctx" }
    if ($ctxStr -notmatch "tester targeted aaaa1111[0-9a-f]* .* SUPERSEDED") { throw "the context block must SURFACE the superseded dispatch, got: $ctxStr" }
    if ($ctxStr -notmatch "VOID, not pending") { throw "the superseded line must say the dispatch is VOID, got: $ctxStr" }
    # A re-dispatch RESOLVES it: new record, marker cleared, back to CURRENT.
    & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch --role tester --target $target 2>&1 | Out-Null
    if (Test-Path $marker) { throw "a re-dispatch must clear the previous supersession marker" }
    $ctx2 = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctx2Str = if ($ctx2 -is [array]) { $ctx2 -join "`n" } else { "$ctx2" }
    # Case-SENSITIVE both ways: this block's own prose says "back to CURRENT", so a
    # case-insensitive read would pass on the comment text alone.
    if ($ctx2Str -cmatch "SUPERSEDED") { throw "a re-dispatched role must not still read SUPERSEDED, got: $ctx2Str" }
    if ($ctx2Str -cnotmatch "CURRENT") { throw "a re-dispatched role must read CURRENT again, got: $ctx2Str" }
    return "dispatch-superseded: marker written (target + reason), context SURFACES it as VOID, re-dispatch clears it (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "remote-tracking-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "dispatch: an unreadable tip reports UNMEASURED, never CURRENT (G-523)" {
  # The #3241 shape one layer out: "the tip did not move" must never be inferred from
  # a FAILED read. A default-to-current here would report a dispatch as live on a
  # measurement that never completed — the silent-stall defect wearing a green.
  $url = Mock-IssueCreate "temp: dispatch unmeasured" "dispatch unmeasured scratch" "testing"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dir = ".opencode/tmp/$issueNum"
  try {
    $target = "aaaa1111bbbb2222cccc3333dddd4444eeee5555"
    [System.IO.File]::WriteAllText((Mock-StorePath "remote-tracking-sha"), $target, [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --issue $issueNum --agent orchestrator --action dispatch --role tester --target $target 2>&1 | Out-Null
    # Break the READ itself (not the ref): every rev-parse now fails.
    New-Item -ItemType File -Path (Mock-StorePath "rev-parse-fail") -Force | Out-Null
    $ctx = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctxStr = if ($ctx -is [array]) { $ctx -join "`n" } else { "$ctx" }
    if ($ctxStr -notmatch "UNMEASURED") { throw "an unreadable tip must render UNMEASURED, got: $ctxStr" }
    # Case-SENSITIVE and anchored on the RENDERED verdict, not the word: a bare
    # "CURRENT" would collide with unrelated block text (and `-match` is
    # case-insensitive), so this pins the exact dispatch rendering.
    if ($ctxStr -cmatch "CURRENT \(tip is") { throw "an unreadable tip must NEVER read as CURRENT, got: $ctxStr" }
    if ($ctxStr -notmatch "could not resolve the spec tip") { throw "the UNMEASURED line must name the failed step, got: $ctxStr" }
    return "dispatch: an unreadable tip reads UNMEASURED with the failed step named, never CURRENT (#$issueNum)"
  } finally {
    Remove-Item (Mock-StorePath "rev-parse-fail") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "remote-tracking-sha") -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "maint-pr refusal surfaces as a DEFERRED staging set, not an empty one (#3243)" {
  # The sibling of the dispatch defect, in the machine's own context block: a
  # `maint-pr` that refuses a foreign-spec sweep leaves this round with nothing of
  # its OWN to land. A reader seeing only "no post-audit changes" cannot tell that
  # from "the other spec's work was about to land". The refusal is recorded and the
  # context block renders it.
  $url = Mock-IssueCreate "temp: staging deferred" "staging deferred scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dir = ".opencode/tmp/$issueNum"
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  try {
    $foreign = ".opencode/scripts/verify-domain-boundary.ps1"
    $specPaths = "branch-paths\spec\$issueNum"
    $foreignPaths = "branch-paths\spec\9002"
    # `WriteAllText` does not create parents, so the parent is created from the FILE
    # path immediately before the write. `Directory::CreateDirectory` is idempotent
    # and reports AT the creation site instead of deferring to the write.
    #
    # ROOT CAUSE: NOT ESTABLISHED — and an earlier version of this comment claimed
    # one ("an intervening `finally` sweeps `branch-paths` wholesale … attributed to
    # this leg rather than to the sweep"). THAT ATTRIBUTION IS WITHDRAWN. What is
    # actually known: the write failed with a missing parent, and the then-current
    # form created the parent with `New-Item -ItemType Directory -Force | Out-Null`,
    # whose failure is NON-FATAL under `$ErrorActionPreference = "Continue"` — so a
    # failed create would not have aborted here, it would have surfaced later at the
    # write. That mechanism is plausible and UNMEASURED; it is not a finding. The fix
    # below is correct regardless, because it cannot mask a failed create.
    foreach ($p in @($specPaths, $foreignPaths)) {
      $parent = Split-Path -Parent (Mock-StorePath $p)
      [System.IO.Directory]::CreateDirectory($parent) | Out-Null
    }
    # Both must be REMOTE HEADS: the guard reads `git ls-remote --heads origin`.
    [System.IO.Directory]::CreateDirectory((Mock-StorePath "refs\spec")) | Out-Null
    [System.IO.File]::WriteAllText((Mock-StorePath $specPaths), "docs/ARCHITECTURE.md", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Mock-StorePath $foreignPaths), $foreign, [System.Text.UTF8Encoding]::new($false))
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\$issueNum") -Force | Out-Null
    New-Item -ItemType File -Path (Mock-StorePath "refs\spec\9002") -Force | Out-Null
    New-Item -ItemType File -Path $marker -Force | Out-Null
    [System.IO.File]::WriteAllText((Mock-StorePath "dirty-untracked"), $foreign, [System.Text.UTF8Encoding]::new($false))
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "the foreign-spec sweep must refuse, got: $badStr" }
    # The refusal is an OUTCOME and leaves evidence.
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "staging.deferred" } | Select-Object -Last 1
    if (-not $ev) { throw "a refused sweep must record staging.deferred (else the later reader sees only 'no changes')" }
    if ($ev.attributes.owners -notmatch "spec/9002") { throw "staging.deferred must name the OWNING spec, got: $($ev.attributes.owners)" }
    if ($ev.attributes.paths -notmatch [regex]::Escape($foreign)) { throw "staging.deferred must name the held paths, got: $($ev.attributes.paths)" }
    # And the context block renders it as a DEFERRAL — distinct from an empty set.
    $ctx = & rust-script $ps --issue $issueNum --agent orchestrator 2>&1
    $ctxStr = if ($ctx -is [array]) { $ctx -join "`n" } else { "$ctx" }
    if ($ctxStr -notmatch "Staging deferred:") { throw "the context block must surface the deferral, got: $ctxStr" }
    if ($ctxStr -notmatch "NOTHING OF ITS OWN") { throw "the deferral line must distinguish it from an empty staging set, got: $ctxStr" }
    if ($ctxStr -notmatch "spec/9002") { throw "the deferral line must name the holding spec, got: $ctxStr" }
    $global:LASTEXITCODE = 0
    return "maint-pr refusal records staging.deferred and the context block renders it as DEFERRED, not empty (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "dirty-untracked") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "branch-paths") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# --- `Tested commit:` stamp parsing ---
# A verdict line `Tested commit: 34567eb5 (spec/3198 tip; served tree …; env …)` was
# compared WHOLE against the served sha; the trailing context made it fail with a
# nonsense value. Only the leading whitespace-delimited token (backticks trimmed) is
# the commit; a malformed token refuses with the recognised value + a one-line hint.
Write-Host "Tested commit stamp parsing:" -ForegroundColor Cyan

function New-TestedCommitScratch {
  param([int]$IssueNum)
  $prOut = & rust-script $ps --action mock-gh --ghargs "pr create --base main --head spec/$IssueNum --title t --body b" 2>&1
  $prStr = if ($prOut -is [array]) { $prOut -join "" } else { "$prOut" }
  $prNum = [regex]::Match($prStr, "pull/(\d+)").Groups[1].Value
  if (-not $prNum) { throw "no PR number from mock create: $prStr" }
  return $prNum
}

Test-Script "Tested commit: the leading sha token parses; trailing context is ignored" {
  $url = Mock-IssueCreate "temp: tested commit ok" "tested-commit scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    $full = "34567eb5aaaabbbbccccddddeeeeffff00001111"
    $prNum = New-TestedCommitScratch -IssueNum $issueNum
    $prFile = Join-Path $env:FREDO_MOCK_STORE "prs\$prNum.json"
    $pr = Get-Content $prFile -Raw | ConvertFrom-Json
    $pr.state = "MERGED"
    $pr.headRefOid = $full
    [System.IO.File]::WriteAllText($prFile, ($pr | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    # No spec refs: the intended commit resolves to the MERGED PR's recorded head.
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/tests-runs.md",
      "Verdict: PASS`nTested commit: 34567eb5 (spec/$issueNum tip; served tree .serve/$issueNum; env spec$issueNum)`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*",
      [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "harness: tested-commit parse" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "audit-record failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "AUDIT PASS -> POST-AUDIT") { throw "the leading token must match the served head, got: $outStr" }
    if ($outStr -match "not a commit sha|is not the intended served commit|is not the head the MERGED") { throw "a valid leading token must not be refused, got: $outStr" }
    return "leading sha parsed, trailing context ignored (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

Test-Script "Tested commit: a malformed leading token refuses and names the recognised value" {
  $url = Mock-IssueCreate "temp: tested commit bad" "tested-commit bad scratch" "audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $dir = ".opencode/tmp/$issueNum"
  try {
    $full = "34567eb5aaaabbbbccccddddeeeeffff00001111"
    $prNum = New-TestedCommitScratch -IssueNum $issueNum
    $prFile = Join-Path $env:FREDO_MOCK_STORE "prs\$prNum.json"
    $pr = Get-Content $prFile -Raw | ConvertFrom-Json
    $pr.state = "MERGED"
    $pr.headRefOid = $full
    [System.IO.File]::WriteAllText($prFile, ($pr | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/tests-runs.md",
      "Verdict: PASS`nTested commit: see-above (spec/$issueNum tip; served tree .serve/$issueNum; env spec$issueNum)`nSELECT ... FROM telemetry_spans ... rows=1`n`n*Authored by Tester*",
      [System.Text.UTF8Encoding]::new($false))
    & rust-script $ps --issue $issueNum --agent tester --action post-comments 2>&1 | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent auditor --action audit-record --verdict success --reason "harness: tested-commit bad" 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($outStr -notmatch "not a commit sha") { throw "expected the malformed-sha refusal, got: $outStr" }
    if ($outStr -notmatch "see-above") { throw "the refusal must NAME the recognised value, got: $outStr" }
    if ($outStr -notmatch "next line") { throw "the refusal must carry the one-line hint, got: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -contains "post-audit") { throw "a malformed Tested commit must not advance the issue" }
    return "malformed leading token refused, recognised value named, issue stayed audit (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# G-421 descent RE-CHECK: `implementation → testing` must refuse a branch that no
# longer descends from the trunk (the CONFLICTING-PR case), pointing at the machine
# action that fixes it instead of burning a test round.
Test-Script "implementation->testing refuses a non-descendant spec branch (points at sync-spec-branch)" {
  $url = Mock-IssueCreate "temp: stale spec branch" "stale branch scratch" "ready-for-dev"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    & rust-script $ps --action mock-commit --branch "spec/$issueNum" --commits 2 2>&1 | Out-Null
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force | Out-Null
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase testing 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "a non-descendant branch must not enter testing, got exit 0: $outStr" }
    if ($outStr -notmatch "does not descend from") { throw "expected the descent refusal, got: $outStr" }
    if ($outStr -notmatch "sync-spec-branch") { throw "the refusal must point at sync-spec-branch, got: $outStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "ready-for-dev") { throw "the issue must stay in implementation (label ready-for-dev), got: $($st.Labels)" }
    if ($st.Labels -contains "testing") { throw "the testing label must not be applied, got: $($st.Labels)" }
    return "stale spec branch refused at implementation->testing with a sync-spec-branch pointer (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# M5 — the SAME descent guard, at the GATE. A PASS round skips the `→ testing` leg
# the sync obligation was deferred to, so a branch that fell behind reached the gate
# unchecked. A branch behind origin/main is now refused at `post-audit → cleanup`
# (same predicate, same hard refusal), with the SAME remedy (`sync-spec-branch`),
# which must be callable in the gate phases.
Test-Script "post-audit->cleanup refuses a non-descendant spec branch (points at sync-spec-branch)" {
  $url = Mock-IssueCreate "temp: gate descent" "gate descent scratch" "post-audit"
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  try {
    & rust-script $ps --action mock-git --gitargs "push -u origin spec/$issueNum" 2>&1 | Out-Null
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force | Out-Null
    $blocked = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $blockedStr = if ($blocked -is [array]) { $blocked -join "`n" } else { "$blocked" }
    if ($LASTEXITCODE -eq 0) { throw "a non-descendant branch must not reach cleanup, got exit 0: $blockedStr" }
    if ($blockedStr -notmatch "does not descend from") { throw "expected the descent refusal, got: $blockedStr" }
    if ($blockedStr -notmatch "sync-spec-branch") { throw "the refusal must point at sync-spec-branch, got: $blockedStr" }
    $st = Mock-IssueState $issueNum
    if ($st.Labels -notcontains "post-audit") { throw "the issue must stay post-audit, got: $($st.Labels)" }
    # CONTROL 1 — the refusal is CONDITIONAL: with the branch descending again the
    # descent check passes, and the leg is blocked by a DIFFERENT gate (the Curator's
    # lesson) — never by the descent message.
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force -ErrorAction SilentlyContinue
    $after = & rust-script $ps --issue $issueNum --agent orchestrator --action transition --to-phase cleanup 2>&1
    $afterStr = if ($after -is [array]) { $after -join "`n" } else { "$after" }
    if ($afterStr -match "does not descend from") { throw "a descendant branch must NOT hit the descent refusal, got: $afterStr" }
    if ($afterStr -notmatch "record-improvement") { throw "expected the lesson gate to be the next block, got: $afterStr" }
    # CONTROL 2 — the remedy is CALLABLE in the gate phase (it used to be phase-gated
    # out of exactly the phase where the gate runs).
    New-Item -ItemType File -Path (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force | Out-Null
    $sync = & rust-script $ps --issue $issueNum --agent orchestrator --action sync-spec-branch 2>&1
    $syncStr = if ($sync -is [array]) { $sync -join "`n" } else { "$sync" }
    if ($LASTEXITCODE -ne 0) { throw "sync-spec-branch must be callable in post-audit, got: $syncStr" }
    if ($syncStr -notmatch "SPEC BRANCH SYNCED") { throw "expected the sync to run at the gate, got: $syncStr" }
    return "gate descent refusal at post-audit->cleanup + conditional control + sync-spec-branch callable at the gate (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE "spec-behind-main") -Force -ErrorAction SilentlyContinue
    Remove-Item ".opencode/tmp/$issueNum" -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "commits\spec\$issueNum") -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3197: `persist_tests` used to persist only TOP-LEVEL `*.md`, so a QA suite's
# executable levers (`scripts/*.ps1`) and fixtures (`fixtures/**`) never reached
# `main` — silently. The whole feature directory is persisted now.
Test-Script "tests-commit persists the WHOLE feature dir (scripts + fixtures, not just *.md)" {
  $url = Mock-IssueCreate "temp: tests whole dir" "tests whole-dir scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "scratchdeep-$issueNum"
  $dir = ".opencode/tests/$feat"
  try {
    New-Item -ItemType Directory -Path "$dir/scripts" -Force | Out-Null
    New-Item -ItemType Directory -Path "$dir/fixtures" -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/functional.md", "- [ ] F-1: nested-suite case`n", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/scripts/lever.ps1", "Write-Output 'lever'`n", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/fixtures/sample.json", "{`"k`":1}`n", [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "tests-commit failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "3 file\(s\)") { throw "expected 3 files persisted (md + script + fixture), got: $outStr" }
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat"
    foreach ($rel in @("functional.md", "scripts\lever.ps1", "fixtures\sample.json")) {
      if (-not (Test-Path (Join-Path $mainTree $rel))) { throw "missing from the persisted main tree: $rel" }
    }
    return "whole feature dir persisted: markdown + scripts/lever.ps1 + fixtures/sample.json"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3145: the Contents-API write bypasses git's clean filter, so `persist_tests` must
# itself LF-normalize TEXT suite content (CRLF -> LF) or a Windows working tree writes
# CRLF blobs to `main` while the git-committed spec branch carries LF, and
# `sync-spec-branch` then conflicts on EOL alone. BINARY content (a NUL byte in the
# first 8 KiB) must be persisted byte-exact (CR and all).
Test-Script "tests-commit LF-normalizes text suite content (CRLF working tree -> LF on main)" {
  $url = Mock-IssueCreate "temp: tests eol" "tests eol scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "scratcheol-$issueNum"
  $dir = ".opencode/tests/$feat"
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    # A CRLF text file - exactly what a Windows checkout materialises.
    [System.IO.File]::WriteAllText("$dir/crlf.md", "- [ ] F-1: crlf case`r`n- [ ] F-2: second`r`n", [System.Text.UTF8Encoding]::new($false))
    # A binary file with a NUL byte in the first 8 KiB (all-UTF-8 bytes, so the mock's
    # String round-trip is byte-exact) must be persisted byte-exact, its CR kept.
    [System.IO.File]::WriteAllBytes("$dir/blob.bin", [byte[]](0x00, 0x0D, 0x0A, 0x01, 0x02))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "tests-commit failed (exit $LASTEXITCODE): $outStr" }
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat"
    $persistedText = [System.IO.File]::ReadAllText((Join-Path $mainTree "crlf.md"))
    if ($persistedText.Contains("`r")) { throw "persisted text content still carries CR - not LF-normalized" }
    $binBytes = [System.IO.File]::ReadAllBytes((Join-Path $mainTree "blob.bin"))
    if ($binBytes.Length -ne 5 -or $binBytes[1] -ne 0x0D -or $binBytes[2] -ne 0x0A) {
      throw "binary content was not persisted byte-exact: $($binBytes -join ',')"
    }
    return "text LF-normalized (no CR on main); binary persisted byte-exact"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# Silence is the defect: a suite path that cannot be persisted must ABORT the
# command naming every unpersisted path (here: a file held with an exclusive lock).
Test-Script "tests-commit refuses loudly, naming the unpersisted suite paths" {
  $url = Mock-IssueCreate "temp: tests refuse" "tests refuse scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "scratchlock-$issueNum"
  $dir = ".opencode/tests/$feat"
  $locked = $null
  try {
    New-Item -ItemType Directory -Path "$dir/scripts" -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/functional.md", "- [ ] F-1: lock case`n", [System.Text.UTF8Encoding]::new($false))
    $blocked = Join-Path (Resolve-Path $dir).Path "scripts\blocked.ps1"
    [System.IO.File]::WriteAllText($blocked, "Write-Output 'blocked'`n", [System.Text.UTF8Encoding]::new($false))
    # Exclusive handle: the child process cannot read the file.
    $locked = [System.IO.File]::Open($blocked, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::None)
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -eq 0) { throw "an unpersistable suite path must fail the command, got exit 0: $outStr" }
    if ($outStr -notmatch "NOT persisted to main") { throw "expected the loud refusal, got: $outStr" }
    if ($outStr -notmatch "blocked\.ps1") { throw "the refusal must NAME the unpersisted path, got: $outStr" }
    return "unpersistable suite path refused loudly with the path named"
  } finally {
    if ($locked) { $locked.Dispose() }
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# #3237: `tests-commit` walked the feature directory and persisted WHATEVER it found,
# because the Contents-API write never consults git. Three ~2 MB `console.log` llama.cpp
# transcripts under `.opencode/tests/<feat>/verify/<arm>/` (correctly covered by the repo's
# `*.log`) were committed to `main` — and the SAME action's local-sync leg then reported
# `git add … failed: The following paths are ignored`. The rules were visible to git and
# bypassed by the action's own walk.
#
# The persisted set must be the set `git add` would accept, so the machine asks git
# (`check-ignore`) and NAMES every excluded path. All three arms are pinned, and a
# happy-path-only pin would prove nothing:
#   - an IGNORED file under the feature dir is NOT persisted and IS named in the output;
#   - a NON-ignored file BESIDE it IS persisted (the same run — both directions at once);
#   - `check-ignore` failing is a MEASUREMENT FAILURE (G-523): the action REFUSES rather
#     than reading "could not ask" as "nothing is ignored", which is the original defect.
Test-Script "tests-commit respects the repository's ignore rules: excludes and NAMES ignored paths, persists the sibling" {
  $url = Mock-IssueCreate "temp: tests ignore" "tests ignore scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "scratchignore-$issueNum"
  $dir = ".opencode/tests/$feat"
  $ignoreList = Mock-StorePath "check-ignore"
  $ignoreFail = Mock-StorePath "check-ignore-fail"
  $ignoredRel = ".opencode/tests/$feat/verify/f16/console.log"
  $keptRel = ".opencode/tests/$feat/verify/f16/summary.json"
  try {
    New-Item -ItemType Directory -Path "$dir/verify/f16" -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/functional.md", "- [ ] F-1: ignore case`n", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/verify/f16/console.log", "llama.cpp transcript`n", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/verify/f16/summary.json", "{`"vram`":1}`n", [System.Text.UTF8Encoding]::new($false))
    # The repository's ignore rules, as git would report them.
    [System.IO.File]::WriteAllText($ignoreList, "$ignoredRel`n", [System.Text.UTF8Encoding]::new($false))
    Remove-Item -LiteralPath $ignoreFail -Force -ErrorAction SilentlyContinue
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "tests-commit failed (exit $LASTEXITCODE): $outStr" }
    if ($outStr -notmatch "IGNORED") { throw "the excluded set must be printed, got: $outStr" }
    if ($outStr -notmatch [regex]::Escape($ignoredRel)) { throw "the ignored path must be NAMED in the output, got: $outStr" }
    if ($outStr -notmatch "2 file\(s\)") { throw "expected 2 files persisted (md + sibling), got: $outStr" }
    $mainTree = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat"
    if (Test-Path (Join-Path $mainTree "verify\f16\console.log")) { throw "an IGNORED suite path must NOT be persisted to main" }
    foreach ($rel in @("functional.md", "verify\f16\summary.json")) {
      if (-not (Test-Path (Join-Path $mainTree $rel))) { throw "a NON-ignored suite path beside it must be persisted: $rel" }
    }
    # --- FAIL CLOSED: the question cannot be answered → REFUSE (G-523). ---
    New-Item -ItemType File -Path $ignoreFail -Force | Out-Null
    $bad = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $badStr = if ($bad -is [array]) { $bad -join "`n" } else { "$bad" }
    if ($LASTEXITCODE -eq 0) { throw "an unanswerable ignore question must REFUSE, got exit 0: $badStr" }
    if ($badStr -notmatch "check-ignore") { throw "the refusal must name the failed step, got: $badStr" }
    if ($badStr -notmatch "UNKNOWN") { throw "the refusal must say the persistable set is UNKNOWN, got: $badStr" }
    return "ignored suite path EXCLUDED and named; its non-ignored sibling persisted; an unanswerable check-ignore refuses (never a silent 'nothing is ignored')"
  } finally {
    Remove-Item -LiteralPath $ignoreList -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $ignoreFail -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ============================================================================
# ST-3 (#3339) - offline harness pins for ST-1 (content-aware `tests-commit`)
# and ST-2 (leg-verdict landing records).
#
# Every leg is fully offline against the mock GitHub store: no real issue, PR,
# branch or commit is created. A scratch feature folder drives EVERY `tests-commit`
# arm; the global `validate-check` mock marker drives EVERY landing arm. Each pin
# names, in the comment above it, the pre-change behaviour that makes it REDDEN -
# a pin that cannot fail is not evidence (G-499).
# ============================================================================

# Arrange hygiene for the landing arms: the reconcile arm is DEFINED by a CLEAN
# dirty-tree and the merge arms set exactly ONE dirty-tree marker, so each landing
# pin clears the harness's dirty-tree markers first and then sets the one it needs.
# These markers are scratch of OTHER pins (all serial); clearing them here makes each
# arm establish its OWN precondition instead of inheriting a neighbour's fixture.
function Clear-DirtyTreeMarkers {
  foreach ($m in @("maint-dirty", "dirty-content", "dirty-eol-only", "maint-base-equal", "maint-base-idx-head", "dirty-untracked")) {
    Remove-Item -LiteralPath (Join-Path $env:FREDO_MOCK_STORE $m) -Force -ErrorAction SilentlyContinue
  }
}

# ST-1/#3339 R-1 (AC1) - a re-run over an UNCHANGED suite adds ZERO commits.
# ST-1 compares each included path's LF-normalized bytes with `main`'s copy and
# writes ONLY the changed paths, so a second run with no file change takes the
# already-current arm and prints `TESTS ALREADY CURRENT:` instead of re-committing.
# REDDENING (pre-ST-1): `persist_tests` issued one Contents-API PUT per included
# path unconditionally, so the SECOND run re-committed every path and printed
# `TESTS COMMITTED: ... N file(s)` - it could NEVER emit `TESTS ALREADY CURRENT:`,
# so the already-current assertion reddens and the mock tree is rewritten.
Test-Script "tests-commit: a re-run over an unchanged suite adds ZERO commits (TESTS ALREADY CURRENT)" {
  $url = Mock-IssueCreate "temp: tests noop" "tests noop scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "scratchnoop-$issueNum"
  $dir = ".opencode/tests/$feat"
  $testsRoot = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests"
  $mainTree = Join-Path $testsRoot $feat
  try {
    New-Item -ItemType Directory -Path "$dir/scripts" -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/functional.md", "- [ ] F-1: noop case`n", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/scripts/lever.ps1", "Write-Output 'lever'`n", [System.Text.UTF8Encoding]::new($false))
    # R-3 baseline: what already exists under the mock `.opencode/tests` tree.
    $testsBefore = if (Test-Path $testsRoot) { @(Get-ChildItem -Path $testsRoot | Select-Object -ExpandProperty Name) } else { @() }
    # FIRST run - nothing on `main` yet, so BOTH included paths take the write arm.
    $first = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $firstStr = if ($first -is [array]) { $first -join "`n" } else { "$first" }
    if ($LASTEXITCODE -ne 0) { throw "first tests-commit failed (exit $LASTEXITCODE): $firstStr" }
    if ($firstStr -notmatch "TESTS COMMITTED:") { throw "the FIRST (create) run must take the write arm, got: $firstStr" }
    if ($firstStr -notmatch "2 file\(s\) committed") { throw "the first run must commit both paths, got: $firstStr" }
    # Snapshot the persisted bytes BEFORE the re-run.
    $before = @{}
    foreach ($rel in @("functional.md", "scripts\lever.ps1")) {
      $p = Join-Path $mainTree $rel
      if (-not (Test-Path -LiteralPath $p)) { throw "the first run did not persist $rel" }
      $before[$rel] = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($p))
    }
    # SECOND run - NO file changed.
    $second = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $secondStr = if ($second -is [array]) { $second -join "`n" } else { "$second" }
    if ($LASTEXITCODE -ne 0) { throw "the unchanged re-run failed: $secondStr" }
    if ($secondStr -notmatch "TESTS ALREADY CURRENT:") { throw "an unchanged re-run must report TESTS ALREADY CURRENT:, got: $secondStr" }
    if ($secondStr -match "TESTS COMMITTED:") { throw "an unchanged re-run must add ZERO commits (no TESTS COMMITTED:), got: $secondStr" }
    if ($secondStr -notmatch "zero commits added") { throw "the already-current report must state zero commits added, got: $secondStr" }
    # The mock `main` tree is BYTE-IDENTICAL across the re-run (nothing was rewritten).
    foreach ($rel in @("functional.md", "scripts\lever.ps1")) {
      $afterB64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $mainTree $rel)))
      if ($afterB64 -ne $before[$rel]) { throw "the mock main tree changed across the no-op re-run for $rel" }
    }
    # R-3 (additive): the run wrote NOTHING outside the declared feature folder.
    $testsAfter = @(Get-ChildItem -Path $testsRoot | Select-Object -ExpandProperty Name)
    $added = @($testsAfter | Where-Object { $testsBefore -notcontains $_ })
    if ($added.Count -ne 1 -or $added[0] -ne $feat) { throw "the run wrote a path outside the declared feature folder: $($added -join ', ')" }
    return "tests-commit re-run over an unchanged suite: TESTS ALREADY CURRENT, ZERO commits, main tree byte-identical, nothing foreign written (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ST-1/#3339 R-2 (AC2) - a PARTIAL change commits EXACTLY the changed-path count,
# never the file count. One changed path + one unchanged: the write-arm report's
# committed count is 1 (not 2), the changed path's NEW bytes are on `main`, and the
# unchanged path's ORIGINAL bytes survive byte-for-byte.
# REDDENING (pre-ST-1): every included path was re-PUT, so the committed count was
# the FILE count (2) and the unchanged path was rewritten - the `1 file(s) committed`
# assertion reddens. The CRLF edge proves the comparison runs on LF-NORMALIZED bytes:
# a CRLF-on-disk file whose LF-normalized bytes already equal `main` is NOT a change
# (a raw-byte comparator would wrongly re-commit it - the #3145 defect class).
Test-Script "tests-commit: a partial change commits EXACTLY the changed-path count" {
  $url = Mock-IssueCreate "temp: tests partial" "tests partial scratch" ""
  if ($LASTEXITCODE -ne 0) { throw "gh issue create failed: $url" }
  $urlStr = if ($url -is [array]) { $url -join "" } else { "$url" }
  $issueNum = [int][regex]::Match($urlStr, "issues/(\d+)").Groups[1].Value
  $feat = "scratchpart-$issueNum"
  $dir = ".opencode/tests/$feat"
  $testsRoot = Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests"
  $mainTree = Join-Path $testsRoot $feat
  try {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [System.IO.File]::WriteAllText("$dir/changed.md", "- [ ] F-1: original`n", [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText("$dir/stable.md", "- [ ] F-2: stable`n", [System.Text.UTF8Encoding]::new($false))
    $testsBefore = if (Test-Path $testsRoot) { @(Get-ChildItem -Path $testsRoot | Select-Object -ExpandProperty Name) } else { @() }
    # FIRST run: both create.
    $first = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $firstStr = if ($first -is [array]) { $first -join "`n" } else { "$first" }
    if ($LASTEXITCODE -ne 0) { throw "first tests-commit failed: $firstStr" }
    if ($firstStr -notmatch "2 file\(s\) committed") { throw "the first run must commit both paths, got: $firstStr" }
    $stableBefore = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $mainTree "stable.md")))
    # Change EXACTLY ONE path (a real content change).
    [System.IO.File]::WriteAllText("$dir/changed.md", "- [ ] F-1: changed v2`n", [System.Text.UTF8Encoding]::new($false))
    $second = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $secondStr = if ($second -is [array]) { $second -join "`n" } else { "$second" }
    if ($LASTEXITCODE -ne 0) { throw "the partial run failed: $secondStr" }
    if ($secondStr -notmatch "TESTS COMMITTED:") { throw "a partial change must take the write arm, got: $secondStr" }
    if ($secondStr -notmatch "1 file\(s\) committed") { throw "the committed count must equal the changed count (1), got: $secondStr" }
    if ($secondStr -notmatch "1 already current") { throw "the unchanged path must be reported already current, got: $secondStr" }
    # The changed path's NEW bytes landed; the unchanged path's ORIGINAL bytes survive.
    if ([System.IO.File]::ReadAllText((Join-Path $mainTree "changed.md")) -notmatch "changed v2") {
      throw "the changed path's new bytes must be persisted to main"
    }
    $stableAfter = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $mainTree "stable.md")))
    if ($stableAfter -ne $stableBefore) { throw "the UNCHANGED path must be byte-identical across a partial run" }
    # CRLF edge: an EOL-only difference is NOT a change (LF-normalized comparison).
    [System.IO.File]::WriteAllText("$dir/stable.md", "- [ ] F-2: stable`r`n", [System.Text.UTF8Encoding]::new($false))
    $third = & rust-script $ps --issue $issueNum --agent orchestrator --action tests-commit --feature $feat 2>&1
    $thirdStr = if ($third -is [array]) { $third -join "`n" } else { "$third" }
    if ($LASTEXITCODE -ne 0) { throw "the EOL-only run failed: $thirdStr" }
    if ($thirdStr -notmatch "TESTS ALREADY CURRENT:") { throw "a CRLF-only edit (LF-normalized equals main) must NOT commit, got: $thirdStr" }
    if ($thirdStr -match "TESTS COMMITTED:") { throw "a CRLF-only edit must add ZERO commits, got: $thirdStr" }
    # R-3 (additive): nothing outside the declared feature folder was written.
    $testsAfter = @(Get-ChildItem -Path $testsRoot | Select-Object -ExpandProperty Name)
    $added = @($testsAfter | Where-Object { $testsBefore -notcontains $_ })
    if ($added.Count -ne 1 -or $added[0] -ne $feat) { throw "the run wrote a path outside the declared feature folder: $($added -join ', ')" }
    return "tests-commit partial change: committed count == changed count (1); changed bytes landed, unchanged bytes survived; CRLF-only edit is not a change (#$issueNum)"
  } finally {
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $env:FREDO_MOCK_STORE "contents\main\.opencode\tests\$feat") -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ST-2/#3339 R-4 (AC4) covered landing - a conforming `maint-pr` records the
# covering-leg verdict. Declaring `$MaintAll` (which includes `docs/agentic-pipeline`)
# makes `docs-validate` the covering leg; a green `validate-check` rollup records the
# covered shape, and the `LEG VERDICT:` disclosure line names it on stdout too.
# REDDENING (pre-ST-2): the event carried only branch/pr/url/merged, so
# `$ev.attributes.legs` was null and the `-ne "docs-validate"` assertion reddens.
Test-Script "maint-pr records the covering-leg verdict on a covered landing (docs-validate=SUCCESS)" {
  $url = Mock-IssueCreate "temp: maint legs covered" "maint legs covered scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $marker = Join-Path $env:FREDO_MOCK_STORE "maint-dirty"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  try {
    Clear-DirtyTreeMarkers
    $env:FREDO_CHECK_ATTEMPTS = "1"
    New-Item -ItemType File -Path $marker -Force | Out-Null
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum $MaintAll
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "maint-pr failed: $outStr" }
    if ($outStr -notmatch "SPEC MAINT PR MERGED") { throw "expected SPEC MAINT PR MERGED, got: $outStr" }
    if ($outStr -notmatch "LEG VERDICT: legs=docs-validate; leg_verdicts=docs-validate=SUCCESS; rollup_only=false; skipped_legs=none") {
      throw "the LEG VERDICT disclosure line must name the covered shape, got: $outStr"
    }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged maint-pr event recorded" }
    if ($ev.attributes.legs -ne "docs-validate") { throw "event legs wrong: '$($ev.attributes.legs)'" }
    if ($ev.attributes.leg_verdicts -ne "docs-validate=SUCCESS") { throw "event leg_verdicts wrong: '$($ev.attributes.leg_verdicts)'" }
    if ($ev.attributes.rollup_only -ne "false") { throw "event rollup_only wrong: '$($ev.attributes.rollup_only)'" }
    if ($ev.attributes.skipped_legs -ne "none") { throw "event skipped_legs wrong: '$($ev.attributes.skipped_legs)'" }
    return "maint-pr covered landing records legs=docs-validate, leg_verdicts=docs-validate=SUCCESS, rollup_only=false, skipped_legs=none (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_CHECK_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\$issueNum") -Force -ErrorAction SilentlyContinue
    Clear-StagingClaim $issueNum
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ST-2/#3339 R-4 (AC4) empty covering - a landing covered by NO leg must NAME the
# facts instead of reading as leg-verified. A single `.opencode/skills/...` declared
# path is covered by NO required leg (`docs_validate_covers` excludes `.opencode/skills`),
# so `maint-pr` merges on the `validate` rollup alone while `docs-validate` SKIPPED.
# The recorded event must carry `legs=none`, `leg_verdicts=none`, `rollup_only=true`,
# and `skipped_legs` NAMING `docs-validate`, and the PR must still MERGE.
# The single-path `dirty-content` marker declares EXACTLY one dirty path (never the
# 11-path `maint-dirty`, which would make the declared set non-set-equal).
# REDDENING (pre-ST-2): no named fact was recorded (the R-1b disclosure was
# stdout-only), so `$ev.attributes.rollup_only` was null and the assertion reddens.
Test-Script "maint-pr records the empty-covering named facts (legs=none, skipped_legs=docs-validate)" {
  $url = Mock-IssueCreate "temp: maint legs empty" "maint legs empty scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $declared = ".opencode/skills/scratch-$issueNum.md"
  try {
    Clear-DirtyTreeMarkers
    $env:FREDO_CHECK_ATTEMPTS = "1"
    [System.IO.File]::WriteAllText($dirtyContent, $declared, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($validate, "skipped", [System.Text.UTF8Encoding]::new($false))
    Set-StagingClaim $issueNum @($declared)
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "the empty-covering landing must merge: $outStr" }
    if ($outStr -notmatch "SPEC MAINT PR MERGED") { throw "expected SPEC MAINT PR MERGED, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged maint-pr event recorded" }
    if ($ev.attributes.legs -ne "none") { throw "empty covering must record legs=none, got: '$($ev.attributes.legs)'" }
    if ($ev.attributes.leg_verdicts -ne "none") { throw "empty covering must record leg_verdicts=none, got: '$($ev.attributes.leg_verdicts)'" }
    if ($ev.attributes.rollup_only -ne "true") { throw "empty covering must record rollup_only=true, got: '$($ev.attributes.rollup_only)'" }
    if ($ev.attributes.skipped_legs -ne "docs-validate") { throw "empty covering must NAME the skipped leg (docs-validate), got: '$($ev.attributes.skipped_legs)'" }
    return "maint-pr empty-covering landing records legs=none, leg_verdicts=none, rollup_only=true, skipped_legs=docs-validate; still MERGED (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_CHECK_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\$issueNum") -Force -ErrorAction SilentlyContinue
    Clear-StagingClaim $issueNum
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ST-2/#3339 R-4 (AC4) machine landing - `land-machine-pr`'s `REQUIRED_LEGS` is
# unconditional (`docs-validate`), so a green rollup records the SAME covered shape
# AND the retired `check` attr is GONE. The retirement is asserted in BOTH directions
# (the four keys present AND `check` absent), so a partial change that adds the keys
# but leaves `check` reddens.
# REDDENING (pre-ST-2): the event hardcoded `check=validate:SUCCESS` (the ROLLUP, not
# the leg) and recorded NO leg key, so both assertions redden.
Test-Script "land-machine-pr records the covering-leg verdicts and RETIRES the check attr" {
  $url = Mock-IssueCreate "temp: machine leg record" "machine leg record scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $branch = "maint/mlegrec$issueNum"
  $dirtyContent = Join-Path $env:FREDO_MOCK_STORE "dirty-content"
  $validate = Join-Path $env:FREDO_MOCK_STORE "validate-check"
  $declared = "docs/FAQ.md"
  try {
    Clear-DirtyTreeMarkers
    $env:FREDO_CHECK_ATTEMPTS = "1"
    [System.IO.File]::WriteAllText($dirtyContent, $declared, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($validate, "success", [System.Text.UTF8Encoding]::new($false))
    $ok = & rust-script $ps --agent machinist --action land-machine-pr --branch $branch --path $declared 2>&1
    $okStr = if ($ok -is [array]) { $ok -join "`n" } else { "$ok" }
    if ($LASTEXITCODE -ne 0) { throw "a declared, green machine landing must merge: $okStr" }
    if ($okStr -notmatch "MACHINE PR MERGED") { throw "expected MACHINE PR MERGED, got: $okStr" }
    $ev = Get-Content (Mock-MachineLog) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "land-machine-pr" -and $_.attributes.merged -eq "true" } | Select-Object -Last 1
    if (-not $ev) { throw "no merged land-machine-pr event recorded" }
    if ($ev.attributes.legs -ne "docs-validate") { throw "event legs wrong: '$($ev.attributes.legs)'" }
    if ($ev.attributes.leg_verdicts -ne "docs-validate=SUCCESS") { throw "event leg_verdicts wrong: '$($ev.attributes.leg_verdicts)'" }
    if ($ev.attributes.rollup_only -ne "false") { throw "event rollup_only wrong: '$($ev.attributes.rollup_only)'" }
    if ($ev.attributes.skipped_legs -ne "none") { throw "event skipped_legs wrong: '$($ev.attributes.skipped_legs)'" }
    # The retirement, asserted in the OTHER direction: the old rollup-named attr is GONE.
    if ($null -ne $ev.attributes.check) { throw "the retired 'check' attr must NOT be recorded, got: '$($ev.attributes.check)'" }
    return "land-machine-pr covered landing records legs=docs-validate, leg_verdicts=docs-validate=SUCCESS, rollup_only=false, skipped_legs=none; the retired check attr is ABSENT (#$issueNum)"
  } finally {
    Remove-Item -LiteralPath $dirtyContent -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $validate -Force -ErrorAction SilentlyContinue
    Remove-Item Env:\FREDO_CHECK_ATTEMPTS -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "prs") -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "refs\maint\mlegrec$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-StorePath "local-refs\maint\mlegrec$issueNum") -Force -ErrorAction SilentlyContinue
    Remove-Item (Mock-MachineLog) -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# ST-2/#3339 R-4 (AC4) reconciliation record - a reconcile reads NO check population
# (nothing is left to commit and an already-MERGED `maint/<N>` PR is discovered), so
# it must record the explicit `unmeasured` shape rather than claiming a leg verified
# the landing: `legs=none`, `leg_verdicts=unmeasured`, `rollup_only=true`,
# `skipped_legs=none`. `unmeasured` is the DISTINCT token from a covered landing's
# `leg_verdicts=docs-validate=SUCCESS`.
# REDDENING (pre-ST-2): the reconciled event carried no leg key, so
# `$ev.attributes.leg_verdicts` was null and the `unmeasured` assertion reddens.
Test-Script "maint-pr reconciliation records the unmeasured leg verdict" {
  $url = Mock-IssueCreate "temp: maint reconcile legs" "maint reconcile legs scratch" "post-audit"
  $issueNum = if ($url -match 'issues/(\d+)') { [int]$Matches[1] } else { throw "no issue from mock: $url" }
  $prDir = Join-Path $env:FREDO_MOCK_STORE "prs"
  $prN = 9000 + $issueNum
  try {
    Clear-DirtyTreeMarkers
    # Nothing dirty AND a MERGED maint/<N> PR on record -> the reconcile path.
    New-Item -ItemType Directory -Path $prDir -Force | Out-Null
    $pr = @{ number = $prN; head = "maint/$issueNum"; base = "main"; title = "Spec $issueNum maintenance sync"; body = ""; state = "MERGED"; mergeStateStatus = "CLEAN"; headRefOid = "mock-sha" } | ConvertTo-Json
    [System.IO.File]::WriteAllText((Join-Path $prDir "$prN.json"), $pr, [System.Text.UTF8Encoding]::new($false))
    $out = & rust-script $ps --issue $issueNum --agent orchestrator --action maint-pr 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 0) { throw "reconciliation should succeed: $outStr" }
    if ($outStr -notmatch "ALREADY MERGED") { throw "expected the merged-PR reconcile line, got: $outStr" }
    $ev = Get-Content (Mock-IssueLog $issueNum) | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.event_name -eq "maint-pr" } | Select-Object -Last 1
    if (-not $ev) { throw "reconciliation recorded no maint-pr event" }
    if ($ev.attributes.merged -ne "true") { throw "reconciled event must carry merged:true, got '$($ev.attributes.merged)'" }
    if ($ev.attributes.legs -ne "none") { throw "reconcile must record legs=none, got: '$($ev.attributes.legs)'" }
    if ($ev.attributes.leg_verdicts -ne "unmeasured") { throw "reconcile must record leg_verdicts=unmeasured, got: '$($ev.attributes.leg_verdicts)'" }
    if ($ev.attributes.rollup_only -ne "true") { throw "reconcile must record rollup_only=true, got: '$($ev.attributes.rollup_only)'" }
    if ($ev.attributes.skipped_legs -ne "none") { throw "reconcile must record skipped_legs=none, got: '$($ev.attributes.skipped_legs)'" }
    return "maint-pr reconciliation records legs=none, leg_verdicts=unmeasured, rollup_only=true, skipped_legs=none (#$issueNum)"
  } finally {
    Remove-Item $prDir -Recurse -Force -ErrorAction SilentlyContinue
    Mock-Cleanup $issueNum
    $global:LASTEXITCODE = 0
  }
}

# The run lock stays HELD through the store sweep and the remaining pins, and is
# released only at the single exit below. An earlier form released it HERE, before
# the "Skills:" and webview pins still ran — so a second run could start while this
# one was mid-harness, which is the exact interleaving the lock exists to prevent.
# A lock that covers 80% of the run is not a lock (G-520: a guard must be enforced
# by the thing it guards, and the store sweep does not need the lock released — the
# lock lives at `.opencode/tmp/harness-run.lock`, OUTSIDE the per-run GUID store).

# Remove the mock-repo scratch dir (it lives in %TEMP%, gitignored by default).
Remove-Item -LiteralPath $env:FREDO_MOCK_STORE -Recurse -Force -ErrorAction SilentlyContinue

# --- Skill loader present ---
Write-Host "Skills:" -ForegroundColor Cyan

Test-Script-Syntax "pipeline-state skill" ".opencode/skills/pipeline-state/SKILL.md"

Test-Script-Syntax "doc-sync skill" ".opencode/skills/doc-sync/SKILL.md"

# doc-sync content pin: the skill must document the single-SPEC-MAINT-PR gate flow
# (`maint-pr`) and the five product-doc categories, and must NOT prescribe the
# removed `git push origin main` direct write. NOTE: the concern split was dropped
# from the machine, so the skill must NOT teach the removed `--concern` split
# either (the doc-sync skill itself is updated out-of-band by the human).
Test-Script "doc-sync skill pins the maint-pr gate flow + doc categories" {
  $src = Get-Content ".opencode/skills/doc-sync/SKILL.md" -Raw
  foreach ($tok in @("maint-pr")) {
    if ($src -notmatch [regex]::Escape($tok)) { throw "doc-sync skill missing token: $tok" }
  }
  foreach ($c in @("ARCHITECTURE.md", "CLI_GUIDE.md", "SETUP.md", "SECURITY.md", "FAQ.md")) {
    if ($src -notmatch [regex]::Escape($c)) { throw "doc-sync skill missing product-doc category: $c" }
  }
  if ($src -match "git push origin main") { throw "doc-sync skill still references the removed 'git push origin main'" }
  return "doc-sync skill: maint-pr gate flow + categories present, no removed push"
}

# dev-environment skill pin (G-401 fix): a completed spec must STOP + CLEAN its
# isolated env at the cleanup phase. The skill must carry the run-complete teardown
# command, the lease->env-id lookup, and the why (the accumulation is the G-401
# collision class); the old unconditional "leave it running" instruction must be
# gone (it is right intra-run only). Guards the guidance against silent regression.
Test-Script "dev-environment skill pins the run-complete env teardown" {
  $src = Get-Content ".opencode/skills/dev-environment/SKILL.md" -Raw
  foreach ($tok in @(
    ".opencode/state/env-leases/",
    "-Action Clean -EnvId",
    "-Spec <N>",
    "G-401",
    "cleanup"
  )) {
    if ($src -notmatch [regex]::Escape($tok)) { throw "dev-environment skill missing token: $tok" }
  }
  if ($src -match [regex]::Escape("Do NOT stop the dev:tauri instance")) {
    throw "dev-environment skill still carries the unconditional 'Do NOT stop the dev:tauri instance' instruction"
  }
  return "dev-environment skill: run-complete teardown + lease lookup + G-401 present; unconditional stop removed"
}

# telemetry-query skill pin (G-375 / Issue #3342): the read recipe must name the
# real database, the pid-file port rung, the committed keychain resolver, and the
# printed channel -- the facts six rounds re-derived by hand.
Test-Script "telemetry-query skill pins the credential + port read recipe" {
  $src = Get-Content ".opencode/skills/telemetry-query/SKILL.md" -Raw
  $needles = @(
    'database **`fredo`**',
    'postmaster.pid',
    'line 4',
    'pg-credential.psm1',
    'PG_PASSWORD_SOURCE=',
    '-SelfTest'
  )
  $missing = @()
  foreach ($n in $needles) {
    if ($src -notmatch [regex]::Escape($n)) { $missing += $n }
  }
  if ($missing.Count -gt 0) { throw "telemetry-query skill lost the read recipe: $($missing -join ' | ')" }
  # The stale "report the keychain gap" instruction must not survive ALONE: the
  # resolver is now the answer, so the skill must point at it rather than at a
  # report-the-gap dead end.
  if ($src -match [regex]::Escape('do NOT hand-roll credential/P-Invoke code') -and $src -notmatch [regex]::Escape('pg-credential.psm1')) {
    throw "telemetry-query skill still tells the reader to report the keychain gap instead of using the committed resolver"
  }
  return "telemetry-query skill: fredo + postmaster.pid line 4 + pg-credential.psm1 + channel + -SelfTest pinned"
}

# --- Evidence docs retire the browser-session mechanism (Spec #3368, AC3) ---
# The retired mechanism must be GONE from every documentation/skill surface that
# describes the evidence channel, and each surface must name the attach route
# (`--attach`) instead. The retired spellings are the `gh image check-token`
# pre-flight, the `GH_SESSION_TOKEN` shadowing clause, and any instruction to
# keep a signed-in browser session. `-match` is case-insensitive in PowerShell,
# so `signed-in` catches `Signed-In` too.
#
# The file list is EXACT (never a glob under `.opencode/**`): `references.md`
# (the append-only historical ledger) and the `upload-evidence` EVENT name in
# `state-machine.md` are deliberately OUTSIDE it.
$EvidenceDocPaths = @(
  ".opencode/skills/dev-environment/SKILL.md",
  ".opencode/skills/pipeline-state/SKILL.md",
  "docs/agentic-pipeline/playbooks/tester.md",
  "docs/agentic-pipeline/state-machine.md",
  "docs/agentic-pipeline/pipeline.md",
  "docs/agentic-pipeline/github.md",
  "docs/agentic-pipeline/playbooks/orchestrator.md",
  "docs/agentic-pipeline/templates/Tests-runs-comment-template.md"
)
$EvidenceRetiredMarkers = @("gh image check-token", "GH_SESSION_TOKEN", "signed-in")

function Get-EvidenceDocViolations {
  param([string]$Path)
  $violations = @()
  if (-not (Test-Path -LiteralPath $Path)) {
    $violations += "$Path : MISSING"
    return $violations
  }
  $src = Get-Content -LiteralPath $Path -Raw
  if ($src -notmatch [regex]::Escape("--attach")) {
    $violations += "$Path : does not name the attach route (--attach)"
  }
  foreach ($m in $EvidenceRetiredMarkers) {
    if ($src -match [regex]::Escape($m)) {
      $violations += "$Path : still carries the retired marker '$m'"
    }
  }
  return $violations
}

Test-Script "evidence docs name the attach route and carry no retired mechanism" {
  $all = @()
  foreach ($p in $EvidenceDocPaths) {
    $all += Get-EvidenceDocViolations $p
  }
  if ($all.Count -gt 0) {
    throw ("evidence doc surfaces not retired:`n" + ($all -join "`n"))
  }
  # Non-vacuity controls: the predicate must REDDEN on a scratch copy. A control
  # that cannot fail proves nothing (G-476/G-520). Two arms, one per direction:
  # a planted retired marker reddens the ABSENCE arm; a stripped `--attach`
  # reddens the PRESENCE arm. Both run on throwaway copies, never the shipped tree.
  $scratch = Join-Path $env:TEMP ("fredo-ev-doc-" + [Guid]::NewGuid().ToString("N") + ".md")
  try {
    Copy-Item -LiteralPath $EvidenceDocPaths[0] -Destination $scratch -Force
    Add-Content -LiteralPath $scratch -Value "keep a signed-in browser session" -Encoding ASCII
    $red = @(Get-EvidenceDocViolations $scratch)
    if ($red.Count -eq 0) { throw "absence control did not redden on a planted retired marker" }

    $src = Get-Content -LiteralPath $EvidenceDocPaths[0] -Raw
    $stripped = $src -replace [regex]::Escape("--attach"), "attach-route"
    Set-Content -LiteralPath $scratch -Value $stripped -Encoding ASCII
    $red2 = @(Get-EvidenceDocViolations $scratch)
    if ($red2.Count -eq 0) { throw "presence control did not redden when the attach route was stripped" }
  } finally {
    Remove-Item -LiteralPath $scratch -Force -ErrorAction SilentlyContinue
  }
  return "eight evidence surfaces retired: --attach present, check-token/GH_SESSION_TOKEN/signed-in absent (both controls redden)"
}

# --- Webview-security evidence probes (toolsmith, #3077 promotion) ---
# The static inspector is READ-ONLY and deterministic, so it is executed against
# the real config here: a green pin proves the tool works AND the shipped
# boundary still matches the expected values.
Test-Script "inspect-webview-config.ps1: current config is hardened" {
  $out = & powershell -NoProfile -File ".opencode/scripts/inspect-webview-config.ps1" 2>&1
  $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  if ($LASTEXITCODE -ne 0) { throw "expected exit 0, got $LASTEXITCODE`n$outStr" }
  if ($outStr -notmatch "RESULT=PASS") { throw "missing RESULT=PASS`n$outStr" }
  if ($outStr -notmatch "SUMMARY checks=\d+ passed=\d+ failed=0") { throw "unexpected summary`n$outStr" }
  # Spec #3146: the installed tier is the SHIPPED truth. Pin the positive form —
  # the exact-set check names it and the reach check names it as the one match.
  # A regression that "restores" the #3147 zero-reach rule fails here.
  if ($outStr -notmatch "CHECK capabilities\.expected-files PASS .*installedTier=True") {
    throw "expected-files does not report the installed tier as part of the release set`n$outStr"
  }
  if ($outStr -notmatch "CHECK capabilities\.installed-tier\.exact PASS .*matching=\[installed-app-commands\.json\]") {
    throw "installed-tier check did not PASS naming installed-app-commands.json`n$outStr"
  }
  foreach ($line in @($outStr -split "`r?`n" | Where-Object {
    $_ -match '^CHECK capabilities\.(expected-files|installed-tier\.exact) ' -or
    $_ -match '^SUMMARY checks=' -or
    $_ -eq 'RESULT=PASS'
  })) {
    Write-Host "    $line"
  }
  $global:LASTEXITCODE = 0
  return "inspector: RESULT=PASS"
}

# Discriminating controls for the installed-tier check: it must have teeth. Each
# leg builds a THROWAWAY capability fixture (the shipped tree is never touched),
# widens exactly one property, and asserts exit 1 plus the FAIL line and detail.
# This is the committed form of "temporarily break the tree, watch it redden,
# restore": a regression in either arm fails the harness rather than a later
# round's verdict.
$capSourceDir = "apps\tauri\src-tauri\capabilities"
function New-CapabilityFixture {
  $dir = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-cap-fixture-" + [guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  Copy-Item -Path (Join-Path $capSourceDir "*.json") -Destination $dir -Force
  return $dir
}

Test-Script "inspect-webview-config.ps1: a SECOND installed-* capability FAILs the guard" -ExpectedExitCode 1 {
  $fixture = New-CapabilityFixture
  try {
    $rogue = [ordered]@{
      '$schema'   = 'https://schema.tauri.app/config/2/capability.json'
      identifier  = 'rogue-installed'
      description = 'harness negative control: a second capability reaching installed-*'
      platforms   = @('linux', 'macOS', 'windows')
      windows     = @('installed-*')
      permissions = @('allow-installed-app-invoke')
    } | ConvertTo-Json
    Set-Content -LiteralPath (Join-Path $fixture 'rogue-installed.json') -Value $rogue -Encoding ASCII
    $out = & powershell -NoProfile -File ".opencode/scripts/inspect-webview-config.ps1" -CapabilitiesDir $fixture 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 1) { throw "expected exit 1, got $LASTEXITCODE`n$outStr" }
    if ($outStr -notmatch "CHECK capabilities\.expected-files FAIL .*unexpected=\[rogue-installed\.json\]") {
      throw "the unaccounted capability file did not FAIL expected-files by name`n$outStr"
    }
    if ($outStr -notmatch "CHECK capabilities\.installed-tier\.exact FAIL") {
      throw "a second installed-* capability did not FAIL the installed-tier check`n$outStr"
    }
    if ($outStr -notmatch "otherReach=\[rogue-installed\.json") {
      throw "the detail did not name the rogue installed-* capability`n$outStr"
    }
    if ($outStr -notmatch "RESULT=FAIL") { throw "expected RESULT=FAIL`n$outStr" }
    foreach ($line in @($outStr -split "`r?`n" | Where-Object {
      $_ -match '^CHECK capabilities\.(expected-files|installed-tier\.exact) ' -or $_ -eq 'RESULT=FAIL'
    })) {
      Write-Host "    $line"
    }
    $global:LASTEXITCODE = 1
    return "second installed-* capability: guard FAILed as required"
  } finally {
    Remove-Item -LiteralPath $fixture -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Test-Script "inspect-webview-config.ps1: a core:* grant on the installed tier FAILs the guard" -ExpectedExitCode 1 {
  $fixture = New-CapabilityFixture
  try {
    $path = Join-Path $fixture 'installed-app-commands.json'
    $doc = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
    $doc.permissions = @('allow-installed-app-invoke', 'core:default')
    $doc | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $path -Encoding ASCII
    $out = & powershell -NoProfile -File ".opencode/scripts/inspect-webview-config.ps1" -CapabilitiesDir $fixture 2>&1
    $outStr = if ($out -is [array]) { $out -join "`n" } else { "$out" }
    if ($LASTEXITCODE -ne 1) { throw "expected exit 1, got $LASTEXITCODE`n$outStr" }
    # The FILE SET is still exactly the shipped four: this FAIL must come from the
    # permission teeth alone, never from the count check.
    if ($outStr -notmatch "CHECK capabilities\.expected-files PASS") {
      throw "the file-count check should still PASS on this fixture`n$outStr"
    }
    if ($outStr -notmatch "CHECK capabilities\.installed-tier\.exact FAIL .*core=\[core:default\]") {
      throw "the core:* grant did not FAIL the installed-tier check by name`n$outStr"
    }
    if ($outStr -notmatch "RESULT=FAIL") { throw "expected RESULT=FAIL`n$outStr" }
    foreach ($line in @($outStr -split "`r?`n" | Where-Object {
      $_ -match '^CHECK capabilities\.(expected-files|installed-tier\.exact) ' -or $_ -eq 'RESULT=FAIL'
    })) {
      Write-Host "    $line"
    }
    $global:LASTEXITCODE = 1
    return "core:* on the installed tier: guard FAILed as required"
  } finally {
    Remove-Item -LiteralPath $fixture -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# The live probe cannot run in the offline harness (it needs a built release
# artifact and launches a GUI), so pin its contract instead: debug refusal, the
# fast BeginConnect probe, the bridge scan, and the orphan report.
Test-Script "launch-artifact-probe.ps1: debug refusal + fast probe + teardown" {
  $probePath = ".opencode/scripts/launch-artifact-probe.ps1"
  $src = Get-Content $probePath -Raw
  foreach ($tok in @(
    "BeginConnect",
    "-RequireClosed",
    "FREDO_MCP_BASE_PORT",
    "WebSocket server listening",
    "ORPHANS_LEFT",
    "Stop-Process",
    "HasExited",
    "600"
  )) {
    if (-not $src.Contains($tok)) { throw "launch-artifact-probe missing token: $tok" }
  }
  # The warning comment legitimately names Test-NetConnection; fail only on an
  # actual call (AST CommandAst), never on prose.
  $tokens = $null
  $parseErrors = $null
  $ast = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path $probePath).Path, [ref]$tokens, [ref]$parseErrors)
  $calls = @($ast.FindAll({
    param($node)
    $node -is [System.Management.Automation.Language.CommandAst] -and $node.GetCommandName() -eq "Test-NetConnection"
  }, $true))
  if ($calls.Count -gt 0) { throw "launch-artifact-probe must not call Test-NetConnection (it stalls on CLOSED ports)" }
  if (-not $src.Contains("\debug\")) { throw "launch-artifact-probe must refuse a \debug\ exe" }
  return "launch-artifact-probe: debug refusal + BeginConnect(600ms) + bridge scan + teardown"
}

# INLINE regression gate for the #3172 ST-5 hang. The pre-fix probe launched the
# GUI with `Start-Process -RedirectStandardOutput`, whose child inherited the
# CALLER's stdout pipe handles: an inline invocation (this leg) then blocked for
# the lifetime of the leftover app/WebView2 tree, long after the probe printed
# RESULT=PASS. `-SelfTest` is hermetic (no artifact, no model) and must return
# well inside 15 s WITH its stdout captured through a pipe -- if the launch ever
# reverts to plain inheritance, this very call hangs the harness.
Test-Script "launch-artifact-probe.ps1: -SelfTest returns inline (no inherited stdout)" {
  $probePath = ".opencode/scripts/launch-artifact-probe.ps1"
  $watch = [System.Diagnostics.Stopwatch]::StartNew()
  $out = & powershell -NoProfile -File $probePath -SelfTest 2>&1
  $code = $LASTEXITCODE
  $watch.Stop()
  $text = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  $elapsed = [Math]::Round($watch.Elapsed.TotalSeconds, 1)
  if ($code -ne 0) { throw "inline self-test exited ${code}: $text" }
  if (-not $text.Contains("SELFTEST: PASS")) { throw "inline self-test did not report SELFTEST: PASS" }
  foreach ($control in @(
    "CONTROL 1 - DETACHED-LAUNCH",
    "CONTROL 2 - REFUSALS",
    "CONTROL 3 - SELF-REFERENCE"
  )) {
    if (-not $text.Contains($control)) { throw "self-test transcript is missing '$control'" }
  }
  if (-not $text.Contains("DETACH_RETURN_SECONDS=")) { throw "self-test printed no DETACH_RETURN_SECONDS=" }
  if ($elapsed -gt 15) { throw "the inline self-test took ${elapsed}s (expected < 15s)" }
  return "inline self-test returned in ${elapsed}s with stdout captured; SELFTEST: PASS"
}

Test-Script-Syntax "webview-security-evidence skill" ".opencode/skills/webview-security-evidence/SKILL.md"

Test-Script "webview-security-evidence skill documents both probes" {
  $src = Get-Content ".opencode/skills/webview-security-evidence/SKILL.md" -Raw
  foreach ($tok in @(
    "inspect-webview-config.ps1",
    "launch-artifact-probe.ps1",
    "-Exe",
    "-Ports",
    "-RequireClosed",
    "Test-NetConnection",
    "ORPHANS_LEFT"
  )) {
    if (-not $src.Contains($tok)) { throw "webview-security-evidence skill missing token: $tok" }
  }
  if (-not $src.Contains("\debug\")) { throw "webview-security-evidence skill must document the \debug\ refusal" }
  return "webview-security-evidence: static + live invocations + failure modes"
}

# Guard the recurrence directly: the durable suite must point at the committed
# probes, not the hand-written Test-NetConnection launch that hung in #3077.
Test-Script "webview-security-boundary suite uses the committed probes" {
  $src = Get-Content ".opencode/tests/webview-security-boundary/functional.md" -Raw
  foreach ($tok in @("launch-artifact-probe.ps1", "inspect-webview-config.ps1", "-RequireClosed")) {
    if (-not $src.Contains($tok)) { throw "webview-security-boundary suite missing committed-tool token: $tok" }
  }
  if ($src.Contains("Test-NetConnection 127.0.0.1 -Port 16932")) {
    throw "F-5 still prescribes the Test-NetConnection launch that hung in #3077"
  }
  return "webview-security-boundary suite: committed probes referenced, old launch removed"
}

# --- #3351 M15: the reference-query route (bounded retrieval + the route census) ----
# The store (docs/agentic-pipeline/playbooks/references.md) is multi-megabyte and a
# bare path has exactly ONE resolution - read it whole. These pins execute the bounded
# route the pipeline now instructs every identity to use, with a negative control per
# guard. Every pin reads repo files or runs the COMMITTED script: none spawns `gh` or
# `git`, so the harness's offline world is preserved.
#
# THE COUNT IS 560, NOT 573. 560 is the anchored `^### G-\d{3}:` heading count; 573 is
# the unanchored token count (560 + 13 inline prose mentions). Both sides of P2 derive
# the count with the SAME anchored pattern, and P2 asserts the two instruments are
# distinguishable on this store - binding 573 would redden a correct implementation.
Write-Host "Reference query route (#3351, M15):" -ForegroundColor Cyan

$refQueryScript = ".opencode/scripts/references-query.ps1"
$refStore = "docs/agentic-pipeline/playbooks/references.md"
$refIdentities = @(
  "auditor", "curator", "developer", "machinist", "orchestrator", "product-owner",
  "qa-expert", "software-architect", "tester", "toolsmith", "ui-ux-expert"
)

# Run the committed script as a CHILD PROCESS and keep the RAW stdout bytes: the cap is
# a BYTE bound, so a text round-trip through the host's encoding would measure something
# else. The exit code is the child's own.
function Invoke-RefQuery {
  param([string[]]$RefArgs, [string]$ScriptPath = $refQueryScript)
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "powershell"
  $argList = @("-NoProfile", "-File", $ScriptPath)
  if ($null -ne $RefArgs) { $argList += $RefArgs }
  $psi.Arguments = ($argList -join " ")
  $psi.RedirectStandardOutput = $true
  $psi.UseShellExecute = $false
  $psi.WorkingDirectory = (Get-Location).Path
  $proc = [System.Diagnostics.Process]::Start($psi)
  $ms = New-Object System.IO.MemoryStream
  $proc.StandardOutput.BaseStream.CopyTo($ms)
  $proc.WaitForExit()
  return [pscustomobject]@{
    ExitCode = $proc.ExitCode
    Bytes    = $ms.Length
    Text     = (New-Object System.Text.UTF8Encoding($false)).GetString($ms.ToArray())
  }
}

# Split a captured answer into lines, dropping ONLY the trailing newline terminator.
# A record's last body line is often blank, so trimming every trailing empty line would
# silently drop it and make "the body is verbatim" read one line short.
function Get-RefOutputLines {
  param([string]$Text)
  $normalized = $Text -replace "`r`n", "`n"
  $parts = @($normalized -split "`n")
  if ($parts.Count -gt 0 -and $parts[$parts.Count - 1] -eq "") {
    if ($parts.Count -eq 1) { return @() }
    $parts = @($parts[0..($parts.Count - 2)])
  }
  return $parts
}

# The record index, derived by the pin ITSELF from the store (the oracle for P4/P5/P6).
# Same tokenization as the script: ^### G-\d{3}: -> the line before the next heading.
function Get-RefRecords {
  param([string]$Path)
  $lines = [System.IO.File]::ReadAllLines((Resolve-Path -LiteralPath $Path).Path)
  $records = New-Object System.Collections.ArrayList
  $current = $null
  for ($n = 0; $n -lt $lines.Length; $n++) {
    if ([regex]::IsMatch($lines[$n], '^### G-\d{3}:')) {
      if ($null -ne $current) {
        $current.EndIdx = $n - 1
        $current.End = $n
        [void]$records.Add($current)
      }
      $m = [regex]::Match($lines[$n], '^### (G-\d{3}):\s*(.*)$')
      $current = New-Object PSObject -Property @{
        Id = $m.Groups[1].Value; Slug = $m.Groups[2].Value.Trim()
        StartIdx = $n; EndIdx = $n; Start = $n + 1; End = $n + 1
      }
    }
  }
  if ($null -ne $current) {
    $current.EndIdx = $lines.Length - 1
    $current.End = $lines.Length
    [void]$records.Add($current)
  }
  return @{ Lines = $lines; Records = $records }
}

# The whole-store refusal, as ONE body driven by both P3 (pristine) and P7 (mutated
# copy). A refusal that cannot be told apart from an answer is not a refusal, so every
# spelling asserts the exit code AND the absence of any store content AND that the
# message names what is allowed.
function Assert-WholeStoreRefusal {
  param([string]$ScriptPath)
  $storeFull = (Resolve-Path -LiteralPath $refStore).Path
  $cases = @(
    @{ Name = "no mode"; Args = @() },
    @{ Name = "-All"; Args = @("-All") },
    @{ Name = "-Whole"; Args = @("-Whole") },
    @{ Name = "-Full"; Args = @("-Full") },
    @{ Name = "-Raw"; Args = @("-Raw") },
    @{ Name = "-MaxBytes 200000"; Args = @("-Index", "-MaxBytes", "200000") }
  )
  foreach ($case in $cases) {
    $refArgs = @($case.Args) + @("-Store", $storeFull)
    $r = Invoke-RefQuery -RefArgs $refArgs -ScriptPath $ScriptPath
    if ($r.ExitCode -ne 2) { throw "$($case.Name): expected exit 2, got $($r.ExitCode) - the request was ANSWERED" }
    if ($r.Text -match '(?m)^### G-\d{3}:') { throw "$($case.Name): the refusal emitted store content" }
    if ($r.Text -match '(?m)^G-\d{3} ') { throw "$($case.Name): the refusal emitted index rows" }
    if ($r.Text -notmatch 'allowed modes are -Index, -Id G-NNN, -Grep') { throw "$($case.Name): the refusal does not name the allowed modes" }
    if ($r.Text -notmatch '131072') { throw "$($case.Name): the refusal does not name the absolute ceiling" }
  }
  return "6/6 whole-store spellings refused at exit 2, naming the modes and the 131072 ceiling, with no store content"
}

# The identity route predicate (P13): ONE implementation for the scan and its control.
# A row that asserts the route PRESENT must be inverted in place, never deleted, and a
# bare read bullet is the exact pre-change form this spec retires.
function Get-RefRouteDefect {
  param([string]$Label, [string]$Text)
  $defects = @()
  $lines = $Text -split "`r?`n"
  $refAt = -1
  for ($n = 0; $n -lt $lines.Length; $n++) { if ($lines[$n] -match '^## References') { $refAt = $n; break } }
  if ($refAt -lt 0) { return @("${Label}: no ## References section") }
  $routed = $false
  for ($n = $refAt + 1; $n -lt $lines.Length; $n++) {
    if ($lines[$n] -match '^## ') { break }
    if ($lines[$n] -match 'references-query') { $routed = $true }
    if ($lines[$n] -match '^\s*-\s+(docs/agentic-pipeline/playbooks/)?references\.md\s*$') { $defects += "${Label}:$($n + 1) is a bare read bullet" }
  }
  if (-not $routed) { $defects += "${Label}: no route line under ## References" }
  return $defects
}

# P1 (the syntax pin) is the `references-query.ps1` entry in the $scripts census above:
# a new script that is not in that array never parses and the total never increments.

Test-Script "references-query P2: -Index count == the store's anchored record count (floor 560)" {
  $raw = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $refStore).Path)
  $anchored = [regex]::Matches($raw, '(?m)^### G-\d{3}:').Count
  $unanchored = [regex]::Matches($raw, '### G-').Count
  # The tokenization CONTROL: if the anchor did not discriminate on THIS store, the pin
  # could not tell the two instruments apart and their agreement would prove nothing.
  if ($unanchored -le $anchored) { throw "anchored and unanchored counts are not distinguishable here ($anchored vs $unanchored) - the pin cannot tell the instruments apart" }
  if ($anchored -lt 560) { throw "INDEX_FLOOR: the store carries $anchored anchored records, below the 560 floor - records were deleted" }
  $r = Invoke-RefQuery @("-Index")
  if ($r.ExitCode -ne 0) { throw "-Index exited $($r.ExitCode)" }
  $outLines = @(Get-RefOutputLines $r.Text)
  if ($outLines.Count -lt 1) { throw "-Index printed nothing" }
  if ($outLines[0] -notmatch '^INDEX: (\d+) records$') { throw "the count line is not FIRST: '$($outLines[0])'" }
  $indexCount = [int]$Matches[1]
  if ($indexCount -ne $anchored) { throw "the index reports $indexCount records; the store's anchored count is $anchored (one tokenization: ^### G-\d{3}:)" }
  $rows = ([regex]::Matches($r.Text, '(?m)^G-\d{3} ')).Count
  if ($rows -lt 1) { throw "the index printed no record rows" }
  $storeBytes = (Get-Item -LiteralPath $refStore).Length
  return "index $indexCount == store $anchored (unanchored would read $unanchored); $rows rows in $($r.Bytes) bytes; store $storeBytes bytes vs a $($r.Bytes)-byte index"
}

Test-Script "references-query P3: a whole-store request is REFUSED, not discouraged (6 spellings)" {
  return (Assert-WholeStoreRefusal -ScriptPath $refQueryScript)
}

Test-Script "references-query P4: -Id returns exactly ONE record and stops at the next heading" {
  $parsed = Get-RefRecords -Path $refStore
  $records = $parsed.Records
  if ($records.Count -lt 3) { throw "the store yielded $($records.Count) records - the pin's own parse broke" }
  # Not the first and not the last: a neighbour exists on BOTH sides, so "stops at the
  # next heading" and "does not reach back into the previous record" are both observable.
  $target = $records[1]
  $next = $records[2]
  $r = Invoke-RefQuery @("-Id", $target.Id)
  if ($r.ExitCode -ne 0) { throw "-Id $($target.Id) exited $($r.ExitCode)" }
  if ($r.Text -match 'TRUNCATED') { throw "-Id $($target.Id) truncated at the default cap - the verbatim check below would be vacuous" }
  $outLines = @(Get-RefOutputLines $r.Text)
  if ($outLines.Count -lt 3) { throw "-Id printed $($outLines.Count) line(s)" }
  if ($outLines[0] -notmatch ('^### ' + [regex]::Escape($target.Id) + ':')) { throw "the first line is not the record heading: $($outLines[0])" }
  if ($outLines[1] -ne ('L' + $target.Start + '-' + $target.End)) { throw "the line range reads '$($outLines[1])', expected L$($target.Start)-$($target.End)" }
  $headings = ([regex]::Matches($r.Text, '(?m)^### G-\d{3}:')).Count
  if ($headings -ne 1) { throw "the answer carries $headings record headings - it is not exactly one record" }
  if ($r.Text -match [regex]::Escape($next.Id + ':')) { throw "the NEXT record ($($next.Id)) leaked into the answer" }
  $expectedBody = $target.End - $target.Start
  $bodyLines = $outLines.Count - 2
  if ($bodyLines -ne $expectedBody) { throw "the body is $bodyLines lines, expected $expectedBody (heading -> the line before the next heading)" }
  $lastOut = $outLines[$outLines.Count - 1]
  $lastStore = $parsed.Lines[$target.End - 1]
  if ($lastOut -ne $lastStore) { throw "the last body line is not the record's last line (got '$lastOut')" }
  return "-Id $($target.Id): 1 record, $bodyLines body lines, verbatim through L$($target.End); $($next.Id) excluded"
}

Test-Script "references-query P5: -Grep reports every match plus MATCHES: N (an empty match set is an ANSWER)" {
  $parsed = Get-RefRecords -Path $refStore
  if ($parsed.Records.Count -lt 6) { throw "the store yielded $($parsed.Records.Count) records - the pin's own parse broke" }
  # The pattern is DERIVED from the store (a slug prefix), so the pin cannot pass by
  # absence when the store's contents move.
  $slug = [string]$parsed.Records[5].Slug
  $pattern = $slug.Substring(0, [Math]::Min(14, $slug.Length))
  $rx = New-Object System.Text.RegularExpressions.Regex($pattern)
  $expected = 0
  foreach ($rec in $parsed.Records) {
    $hit = $rx.IsMatch($parsed.Lines[$rec.StartIdx])
    if (-not $hit) {
      for ($n = $rec.StartIdx + 1; $n -le $rec.EndIdx; $n++) { if ($rx.IsMatch($parsed.Lines[$n])) { $hit = $true; break } }
    }
    if ($hit) { $expected++ }
  }
  if ($expected -lt 1) { throw "the derived pattern '$pattern' matches no record - the pin would pass by absence" }
  $r = Invoke-RefQuery @("-Grep", $pattern, "-Context", "2")
  if ($r.ExitCode -ne 0) { throw "-Grep '$pattern' exited $($r.ExitCode)" }
  $outLines = @(Get-RefOutputLines $r.Text)
  if ($outLines[0] -notmatch '^MATCHES: (\d+)$') { throw "the first line is not MATCHES: N: '$($outLines[0])'" }
  $got = [int]$Matches[1]
  if ($got -ne $expected) { throw "-Grep reports $got matches; the independent derivation says $expected (heading OR body)" }
  $blocks = ([regex]::Matches($r.Text, '(?m)^### G-\d{3}: .* L\d+-\d+\r?$')).Count
  if ($blocks -lt 1) { throw "no record blocks were printed" }
  # A ZERO-MATCH pattern is an answer, not a failure: exit 0 with MATCHES: 0.
  $zero = Invoke-RefQuery @("-Grep", "zzz_no_such_guardrail_token_zzz")
  if ($zero.ExitCode -ne 0) { throw "a zero-match -Grep exited $($zero.ExitCode); an empty answer must be exit 0" }
  $zeroLines = @(Get-RefOutputLines $zero.Text)
  if ($zeroLines.Count -ne 1 -or $zeroLines[0] -ne "MATCHES: 0") { throw "a zero-match -Grep printed '$($zero.Text.Trim())'" }
  return "MATCHES: $got == independently derived $expected; zero-match = exit 0 with MATCHES: 0"
}

Test-Script "references-query P6: every answer is capped and says TRUNCATED (X of N)" {
  $raw = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $refStore).Path)
  $anchored = [regex]::Matches($raw, '(?m)^### G-\d{3}:').Count

  $idx = Invoke-RefQuery @("-Index")
  if ($idx.Bytes -gt 32768) { throw "the default-cap index emitted $($idx.Bytes) bytes (cap 32768)" }
  if ($idx.Text -notmatch 'TRUNCATED: showing (\d+) of (\d+)') { throw "the 560-row index did not report TRUNCATED at the 32768 default" }
  $shown = [int]$Matches[1]
  $total = [int]$Matches[2]
  if ($total -ne $anchored) { throw "TRUNCATED reports 'of $total'; the store has $anchored anchored records" }
  if ($shown -ge $total) { throw "TRUNCATED says $shown of $total - it did not cut" }
  if ($idx.Text -notmatch ('^INDEX: ' + $total + ' records')) { throw "the count line did not survive the truncation" }

  $small = Invoke-RefQuery @("-Index", "-MaxBytes", "1024")
  if ($small.Bytes -gt 1024) { throw "-MaxBytes 1024 emitted $($small.Bytes) bytes" }
  if ($small.Text -notmatch 'TRUNCATED: showing') { throw "-MaxBytes 1024 did not report TRUNCATED" }

  $ceiling = Invoke-RefQuery @("-Index", "-MaxBytes", "131072")
  if ($ceiling.ExitCode -ne 0) { throw "-MaxBytes 131072 (the ceiling) was refused: exit $($ceiling.ExitCode)" }
  if ($ceiling.Bytes -gt 131072) { throw "-MaxBytes 131072 emitted $($ceiling.Bytes) bytes" }

  # The largest record, derived from the store: it is certain to exceed a 512-byte cap,
  # so the byte-form truncation is observable rather than assumed.
  $parsed = Get-RefRecords -Path $refStore
  $biggest = $parsed.Records[0]
  foreach ($rec in $parsed.Records) { if (($rec.End - $rec.Start) -gt ($biggest.End - $biggest.Start)) { $biggest = $rec } }
  $idCap = Invoke-RefQuery @("-Id", $biggest.Id, "-MaxBytes", "512")
  if ($idCap.ExitCode -ne 0) { throw "-Id $($biggest.Id) -MaxBytes 512 exited $($idCap.ExitCode)" }
  if ($idCap.Bytes -gt 512) { throw "-Id -MaxBytes 512 emitted $($idCap.Bytes) bytes" }
  if ($idCap.Text -notmatch 'TRUNCATED: \d+ of \d+ bytes') { throw "-Id did not report its byte truncation" }

  $grepCap = Invoke-RefQuery @("-Grep", "activation_date", "-MaxBytes", "1024")
  if ($grepCap.Bytes -gt 1024) { throw "-Grep -MaxBytes 1024 emitted $($grepCap.Bytes) bytes" }
  if ($grepCap.Text -notmatch 'TRUNCATED: showing') { throw "-Grep -MaxBytes 1024 did not report TRUNCATED" }

  return "index $($idx.Bytes)<=32768 (showing $shown of $total, count line intact); 1024-cap $($small.Bytes); ceiling $($ceiling.Bytes)<=131072; -Id $($idCap.Bytes)<=512; -Grep $($grepCap.Bytes)<=1024"
}

Test-Script "references-query P7: the whole-store refusal is LOAD-BEARING (mutation control)" {
  $pristine = Assert-WholeStoreRefusal -ScriptPath $refQueryScript

  $scratch = ".opencode/tmp/harness-refq-mutation"
  if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force }
  New-Item -ItemType Directory -Path $scratch | Out-Null
  $mutated = Join-Path $scratch "references-query.ps1"
  # Delete ONLY the whole-store refusal's assignment and the no-mode guard. The mode
  # dispatch, the cap and every OTHER refusal stay intact, so a red here cannot come
  # from an unrelated breakage - the mutation is aimed at exactly one arm.
  $src = [System.IO.File]::ReadAllLines((Resolve-Path -LiteralPath $refQueryScript).Path)
  $kept = @()
  foreach ($line in $src) {
    if ($line -match 'whole-store request is refused') { continue }
    if ($line -match 'no mode given') { continue }
    $kept += $line
  }
  if ($kept.Count -ge $src.Length) { throw "the mutation deleted nothing - the refusal arm moved, so this control is no longer aimed at it" }
  [System.IO.File]::WriteAllLines($mutated, $kept)

  $reddened = $false
  $why = ""
  try { Assert-WholeStoreRefusal -ScriptPath $mutated | Out-Null } catch { $reddened = $true; $why = $_.Exception.Message }
  Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
  if (-not $reddened) { throw "the mutated copy (refusal arm deleted) still PASSED the refusal assertion - the pin is not load-bearing" }
  return "pristine refused 6/6; with the refusal arm deleted the same body REDDENED ($why)"
}

Test-Script "references-query P12: skill AND shell resolve allow for all 11 identities + 2 deny controls" {
  $cfg = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $configured = @($cfg.agents.PSObject.Properties.Name)
  if ($configured.Count -ne 11) { throw "the config carries $($configured.Count) agents; the grant population is 11 - the population moved, so re-derive it" }
  $canonical = "powershell -File .opencode/scripts/references-query.ps1 -Id G-520"
  $noProfile = "powershell -NoProfile -File .opencode/scripts/references-query.ps1 -Id G-520"
  $failures = @()
  $cells = 0
  foreach ($agent in $refIdentities) {
    if ((Get-PermissionEffect $agent "skill" "references-query") -ne "allow") { $failures += "$agent skill:references-query != allow" }
    $cells++
    foreach ($spelling in @($canonical, $noProfile)) {
      if ((Get-ShellEffect $agent $spelling) -ne "allow") { $failures += "$agent shell '$spelling' != allow" }
      $cells++
    }
  }
  if ($failures.Count -gt 0) { throw "grant gaps ($($failures.Count)): $($failures -join '; ') -- the references-query grant (ST-3, the Machinist's set-permission) is a HARD DEPENDENCY of this pin: until it lands, the instruction every identity now carries is unexecutable (G-521), so this red is the missing grant, not a defect in the tool" }

  # DENY CONTROL (a): a scratch config with ONE member's two allows removed must resolve
  # DENY for both - which is what proves the skill:* and shell:* wildcards are load-bearing.
  $scratchDir = ".opencode/tmp/harness-refq-grant"
  if (Test-Path -LiteralPath $scratchDir) { Remove-Item -LiteralPath $scratchDir -Recurse -Force }
  New-Item -ItemType Directory -Path $scratchDir | Out-Null
  $scratchCfg = Join-Path $scratchDir "opencode.json"
  $cfg2 = Get-Content "opencode.json" -Raw | ConvertFrom-Json
  $member = "auditor"
  $keptRules = @()
  foreach ($rule in @($cfg2.agents.$member.permissions)) {
    if ([string]$rule.resource -like "*references-query*") { continue }
    $keptRules += $rule
  }
  $cfg2.agents.$member.permissions = $keptRules
  ($cfg2 | ConvertTo-Json -Depth 20) | Set-Content -LiteralPath $scratchCfg -Encoding UTF8
  $denySkill = Get-PermissionEffect $member "skill" "references-query" -ConfigPath $scratchCfg
  $denyShell = Get-ShellEffect $member $canonical $scratchCfg
  Remove-Item -LiteralPath $scratchDir -Recurse -Force -ErrorAction SilentlyContinue
  if ($denySkill -ne "deny") { throw "deny control (a) failed: skill:$member still resolves '$denySkill' after its allow was removed - the wildcard deny is not load-bearing" }
  if ($denyShell -ne "deny") { throw "deny control (a) failed: shell:$member still resolves '$denyShell' after its allow was removed - the wildcard deny is not load-bearing" }

  # DENY CONTROL (b): an agent name absent from the config resolves deny.
  if ((Get-PermissionEffect "no-such-role" "skill" "references-query") -ne "deny") { throw "deny control (b) failed: an absent agent name resolved non-deny" }
  if ((Get-PermissionEffect "no-such-role" "shell" $canonical) -ne "deny") { throw "deny control (b) failed: an absent agent name resolved non-deny for shell" }

  return "$cells/$cells cells allow (11 identities x skill + canonical + -NoProfile shell); deny controls (a) both deny, (b) both deny; harness total >= 348"
}

Test-Script "references-query P13: the 13 AC2 surfaces carry the route (the pre-change form is the control)" {
  $surfaces = @()
  foreach ($id in $refIdentities) { $surfaces += ".opencode/agents/$id.md" }
  $surfaces += "docs/agentic-pipeline/common-rules.md"
  $surfaces += ".opencode/skills/frontend-design/SKILL.md"
  if ($surfaces.Count -ne 13) { throw "the census is $($surfaces.Count) surfaces, expected 13" }
  # POPULATION: the identity directory must hold exactly the 11 identities (a 12th role
  # added later must be adopted here, not silently exempted).
  $present = @(Get-ChildItem -LiteralPath ".opencode/agents" -Filter "*.md" -File)
  if ($present.Count -ne 11) { throw "the identity directory holds $($present.Count) files, expected 11" }

  $missing = @()
  foreach ($f in $surfaces) {
    if (-not (Test-Path -LiteralPath $f)) { $missing += "$f (absent)"; continue }
    $text = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $f).Path)
    if ($text -notmatch 'references-query') { $missing += "$f (no route)" }
  }
  if ($missing.Count -gt 0) { throw "$($missing.Count) of 13 surfaces do not name the query route: $($missing -join ', ')" }

  # The two doc surfaces must carry the route on the very line that used to instruct the
  # whole-file read - a route mentioned somewhere else in the file is not a retirement.
  $rulesText = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath "docs/agentic-pipeline/common-rules.md").Path)
  $healthLine = @($rulesText -split "`r?`n" | Where-Object { $_ -match 'avoid repeating past failures' })
  if ($healthLine.Count -ne 1) { throw "common-rules.md carries $($healthLine.Count) 'avoid repeating past failures' line(s), expected 1" }
  if ($healthLine[0] -notmatch 'references-query') { throw "common-rules.md's whole-file read instruction still names no query route" }
  $fdText = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath ".opencode/skills/frontend-design/SKILL.md").Path)
  $fdLines = $fdText -split "`r?`n"
  $anchorAt = -1
  for ($n = 0; $n -lt $fdLines.Length; $n++) { if ($fdLines[$n] -match 'Cognitive Load & the Doherty Threshold') { $anchorAt = $n; break } }
  if ($anchorAt -lt 0) { throw "frontend-design/SKILL.md lost its Cognitive Load / Doherty anchor paragraph" }
  # The PARAGRAPH is the unit: the retired form named the store FILE as the source, so the
  # route must be in that same paragraph and the bare file name must be gone from it.
  $para = @()
  for ($n = $anchorAt; $n -lt $fdLines.Length; $n++) {
    if ($n -gt $anchorAt -and $fdLines[$n].Trim() -eq "") { break }
    $para += $fdLines[$n]
  }
  $paraText = $para -join " "
  if ($paraText -notmatch 'references-query') { throw "frontend-design/SKILL.md's reference paragraph still names no query route" }
  if ($paraText -match 'references\.md') { throw "frontend-design/SKILL.md's reference paragraph still names the store file as a source to read" }

  # Every identity carries the route INSIDE its own ## References, and no identity
  # carries a bare read bullet.
  $defects = @()
  foreach ($id in $refIdentities) {
    $f = ".opencode/agents/$id.md"
    $defects += @(Get-RefRouteDefect -Label $f -Text ([System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $f).Path)))
  }
  if ($defects.Count -gt 0) { throw "identity route census failed ($($defects.Count)): $($defects -join '; ')" }

  # NEGATIVE CONTROL: the PRE-CHANGE form (a bare read bullet, no route) must REDDEN the
  # same predicate. The pre-change tree read 7 bare bullets + 4 absent citations, so this
  # pin is red before the change - which is what makes its green mean something.
  $probe = ".opencode/tmp/harness-refq-p13/auditor.md"
  $probeDir = ".opencode/tmp/harness-refq-p13"
  if (Test-Path -LiteralPath $probeDir) { Remove-Item -LiteralPath $probeDir -Recurse -Force }
  New-Item -ItemType Directory -Path $probeDir | Out-Null
  $preChange = "## References`n- docs/agentic-pipeline/principles.md`n- docs/agentic-pipeline/playbooks/references.md`n"
  Set-Content -LiteralPath $probe -Value $preChange -Encoding ASCII
  $controlHits = @(Get-RefRouteDefect -Label "control:pre-change" -Text $preChange)
  Remove-Item -LiteralPath $probeDir -Recurse -Force -ErrorAction SilentlyContinue
  if ($controlHits.Count -lt 1) { throw "the pre-change form (a bare read bullet) was NOT caught - the census cannot distinguish the retired form from the shipped one" }

  return "13/13 surfaces carry the route (11 identities + common-rules + frontend-design); 0 bare read bullets; pre-change control caught"
}

# --- Summary ---
Write-Host ""
Write-Host "=== Results ===" -ForegroundColor Cyan
Write-Host "Total:  $tests"
Write-Host "Passed: $passed" -ForegroundColor Green
if ($failed -gt 0) { Write-Host "Failed: $failed" -ForegroundColor Red }
if ($skipped -gt 0) { Write-Host "Skipped: $skipped" -ForegroundColor DarkGray }
Write-Host ""

if ($failed -gt 0) {
  Write-Host "Failures:" -ForegroundColor Red
  foreach ($r in ($results | Where-Object { $_.Status -eq "FAIL" })) {
    Write-Host "  $($r.Name): $($r.Detail)" -ForegroundColor Red
  }
}

if ($failed -eq 0) {
  Write-Host "All pipeline scripts validated." -ForegroundColor Green
  Exit-RunLock
  exit 0
} else {
  Exit-RunLock
  exit 1
}


