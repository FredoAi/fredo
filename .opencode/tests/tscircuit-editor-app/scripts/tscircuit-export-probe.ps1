#!/usr/bin/env pwsh
<#
.SYNOPSIS
  QA-authored live harness for the Spec #3584 (Slice 2B-1) local-backend export
  write route: `POST /api/exports/write` (R-1.1 .. R-1.6).

.DESCRIPTION
  The existing read-only host probe (`tscircuit-backend-probe.ps1`) intentionally
  allows `-Method POST` only WITHOUT a bearer token (a 401 refusal), so it cannot
  drive the authenticated export write route. This harness is the QA-owned
  instrument (D-SA-3) that can:

  - launch a real `tscircuit-backend.exe` (default: the STAGED package binary
    `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`) as a
    child process with its own fresh loopback port, bearer token and scratch
    data dir (the backend's own `FREDO_LOCAL_BACKEND_PORT` /
    `FREDO_LOCAL_BACKEND_TOKEN` / `FREDO_LOCAL_BACKEND_DATA_DIR` contract, the
    same env vars the host sets under the #3504 local-backend consent);
  - drive the route matrix (valid write + design-id derivation + overwrite,
    bearer gate, containment / shape refusals, 400 / 404 / 413 / 500 mappings,
    access log) and assert each observable against the contract in the plan's
    `### API Contracts & Data Models` and `### Binding Names Block`;
  - print `KEY=value` lines and `CASE <name> PASS|FAIL` lines only (a faithful
    driver + comparator; the caller quotes the output).

  It writes nothing outside the scratch data dir it creates under
  `.opencode/tmp/<issue>/export-probe/` and stops only the child process it
  started. It is NOT a product row by itself: the tester runs it and scores the
  rows F-80..F-85 / F-94 (Spec #3584).

  Usage (through the committed exit-code wrapper — the tester's sandbox):
    powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action SelfTest"
    powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action ExportMatrix"

  Exit codes:
    0  every case PASSED (`RESULT=pass PASSED=<n> FAILED=0`)
    1  a subject case FAILED (`RESULT=fail ... FAILED=<m>`), or the staged exe
       is absent (`RESULT=blocked EXE_EXISTS=false`)
    2  instrument failure (`SELFTEST=fail` or a harness error)

.PARAMETER Action
  SelfTest      first-green control (comparator positive + corrupted-input
                negative leg, loopback listener, JSON-string escaping)
  ExportMatrix  the live route matrix against the staged binary

.PARAMETER Exe
  Backend executable. Default: the repo's staged package binary
  `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`.

.PARAMETER DataDirRoot
  Base directory for the per-run scratch data dir. Default:
  `<repo>/.opencode/tmp/3584/export-probe`.

.PARAMETER RunLabel
  Optional label suffix for the per-run scratch data dir.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('SelfTest', 'ExportMatrix')]
  [string]$Action,
  [string]$Exe = '',
  [string]$DataDirRoot = '',
  [string]$RunLabel = ''
)

$ErrorActionPreference = 'Stop'

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
if (-not $Exe) {
  $Exe = Join-Path $RepoRoot 'third-party-apps\tscircuit-editor\backend\tscircuit-backend.exe'
}
if (-not $DataDirRoot) {
  $DataDirRoot = Join-Path $RepoRoot '.opencode\tmp\3584\export-probe'
}

$script:CasePassed = 0
$script:CaseFailed = 0

function ConvertTo-JsonString {
  param([string]$Value)
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  foreach ($ch in $Value.ToCharArray()) {
    $code = [int]$ch
    if ($ch -eq '"') { [void]$sb.Append('\"') }
    elseif ($ch -eq '\') { [void]$sb.Append('\\') }
    elseif ($code -lt 32) { [void]$sb.Append(('\u{0:x4}' -f $code)) }
    else { [void]$sb.Append($ch) }
  }
  [void]$sb.Append('"')
  return $sb.ToString()
}

function Compare-Value {
  param([string]$Name, $Expected, $Actual)
  $ok = ([string]$Expected -eq [string]$Actual)
  if ($ok) {
    $script:CasePassed++
    [Console]::Out.WriteLine('CASE ' + $Name + ' PASS')
  } else {
    $script:CaseFailed++
    [Console]::Out.WriteLine('CASE ' + $Name + ' FAIL expected=[' + [string]$Expected + '] actual=[' + [string]$Actual + ']')
  }
  return $ok
}

function Test-Contains {
  param([string]$Haystack, [string]$Needle)
  if ($null -eq $Haystack) { return $false }
  return ($Haystack.IndexOf($Needle, [System.StringComparison]::Ordinal) -ge 0)
}

function Send-ProbeHttp {
  param(
    [int]$Port,
    [string]$Method = 'GET',
    [string]$Path = '/api/health',
    [string]$Token = '',
    [string]$Body = ''
  )
  $result = [pscustomobject]@{ status = 0; body = ''; cors = ''; vary = ''; error = '' }
  try {
    $request = [System.Net.HttpWebRequest]::Create('http://127.0.0.1:' + $Port + $Path)
    $request.Method = $Method
    $request.Timeout = 10000
    $request.ReadWriteTimeout = 10000
    $request.KeepAlive = $false
    if ($Token) { $request.Headers.Add('Authorization', 'Bearer ' + $Token) }
    if ($Method -eq 'POST') {
      $request.ContentType = 'application/json'
      $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
      $request.ContentLength = $bodyBytes.Length
      $bodyStream = $request.GetRequestStream()
      if ($bodyBytes.Length -gt 0) { $bodyStream.Write($bodyBytes, 0, $bodyBytes.Length) }
      $bodyStream.Dispose()
    }
  } catch {
    $result.error = 'request-error: ' + $_.Exception.Message
    return $result
  }
  try {
    $response = $request.GetResponse()
    $result.status = [int]$response.StatusCode
    $result.cors = [string]$response.Headers['Access-Control-Allow-Origin']
    $result.vary = [string]$response.Headers['Vary']
    $stream = $response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($stream)
    $result.body = $reader.ReadToEnd()
    $reader.Dispose()
    $response.Close()
  } catch [System.Net.WebException] {
    $webResponse = $_.Exception.Response
    if ($null -ne $webResponse) {
      $result.status = [int]$webResponse.StatusCode
      $result.cors = [string]$webResponse.Headers['Access-Control-Allow-Origin']
      $result.vary = [string]$webResponse.Headers['Vary']
      $stream = $webResponse.GetResponseStream()
      if ($null -ne $stream) {
        $reader = New-Object System.IO.StreamReader($stream)
        $result.body = $reader.ReadToEnd()
        $reader.Dispose()
      }
      $webResponse.Close()
    } else {
      $result.error = 'connect-failed: ' + $_.Exception.Message
    }
  }
  return $result
}

function Send-OversizeHead {
  param([int]$Port, [string]$Token)
  # A header-only request whose Content-Length (64 MiB + 1) exceeds
  # MAX_BODY_BYTES: the backend refuses from the header before reading a body
  # (main.rs read_request content-length check -> RequestError::TooLarge -> 413).
  $result = [pscustomobject]@{ status = 0; body = ''; error = '' }
  $client = $null
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', $Port)
    $stream = $client.GetStream()
    $stream.ReadTimeout = 10000
    $head = 'POST /api/exports/write HTTP/1.1' + "`r`n" +
      'Host: 127.0.0.1:' + $Port + "`r`n" +
      'Authorization: Bearer ' + $Token + "`r`n" +
      'Content-Type: application/json' + "`r`n" +
      'Content-Length: 67108865' + "`r`n" +
      'Connection: close' + "`r`n`r`n"
    $bytes = [System.Text.Encoding]::ASCII.GetBytes($head)
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush()
    $reader = New-Object System.IO.StreamReader($stream)
    $statusLine = $reader.ReadLine()
    if ($statusLine -and ($statusLine -match '^HTTP/\d\.\d\s+(\d{3})')) {
      $result.status = [int]$Matches[1]
    }
    $rest = $reader.ReadToEnd()
    $result.body = $rest
    $reader.Dispose()
    $stream.Dispose()
  } catch {
    $result.error = $_.Exception.Message
  } finally {
    if ($null -ne $client) { try { $client.Close() } catch { } }
  }
  return $result
}

function Get-FreeLoopbackPort {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $port = [int]$listener.LocalEndpoint.Port
  $listener.Stop()
  return $port
}

function Start-ProbeBackend {
  param([string]$ExePath, [string]$DataDirPath, [int]$Port, [string]$Token)
  $oldPort = $env:FREDO_LOCAL_BACKEND_PORT
  $oldToken = $env:FREDO_LOCAL_BACKEND_TOKEN
  $oldData = $env:FREDO_LOCAL_BACKEND_DATA_DIR
  try {
    $env:FREDO_LOCAL_BACKEND_PORT = [string]$Port
    $env:FREDO_LOCAL_BACKEND_TOKEN = $Token
    $env:FREDO_LOCAL_BACKEND_DATA_DIR = $DataDirPath
    $process = Start-Process -FilePath $ExePath -WorkingDirectory $DataDirPath -PassThru -WindowStyle Hidden
  } finally {
    if ($null -eq $oldPort) { Remove-Item Env:FREDO_LOCAL_BACKEND_PORT -ErrorAction SilentlyContinue } else { $env:FREDO_LOCAL_BACKEND_PORT = $oldPort }
    if ($null -eq $oldToken) { Remove-Item Env:FREDO_LOCAL_BACKEND_TOKEN -ErrorAction SilentlyContinue } else { $env:FREDO_LOCAL_BACKEND_TOKEN = $oldToken }
    if ($null -eq $oldData) { Remove-Item Env:FREDO_LOCAL_BACKEND_DATA_DIR -ErrorAction SilentlyContinue } else { $env:FREDO_LOCAL_BACKEND_DATA_DIR = $oldData }
  }
  $ready = $false
  for ($i = 0; $i -lt 120; $i++) {
    $probe = Send-ProbeHttp -Port $Port -Method 'GET' -Path '/api/health' -Token ''
    if ($probe.status -eq 401) { $ready = $true; break }
    if ($process.HasExited) { break }
    Start-Sleep -Milliseconds 150
  }
  if (-not $ready) {
    if (-not $process.HasExited) { try { $process.Kill(); $process.WaitForExit(5000) | Out-Null } catch { } }
    throw ('backend did not become ready on 127.0.0.1:' + $Port + ' (exe=' + $ExePath + ')')
  }
  return $process
}

function Stop-ProbeBackend {
  param($Process)
  if ($null -eq $Process) { return }
  try {
    if (-not $Process.HasExited) {
      $Process.Kill()
      [void]$Process.WaitForExit(5000)
    }
  } catch {
    Write-Output ('CLEANUP_NOTE=' + $_.Exception.Message)
  }
}

function Write-DesignSeed {
  param([string]$DataDirPath, [string]$DesignName)
  $designsDir = Join-Path $DataDirPath 'designs'
  [void](New-Item -ItemType Directory -Path $designsDir -Force)
  $json = '{"version":1,"id":"default","name":' + (ConvertTo-JsonString $DesignName) +
    ',"files":{"index.tsx":"export default () => <board />"},"updatedAt":"2026-01-01T00:00:00Z"}'
  # Write UTF-8 WITHOUT a BOM: Windows PowerShell 5.1's `Set-Content -Encoding UTF8` emits a
  # BOM, which the backend's minimal JSON parser rejects (the seeded design would be ignored).
  [System.IO.File]::WriteAllText((Join-Path $designsDir 'default.json'), $json, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-ExportDirEntries {
  param([string]$DataDirPath, [string]$DesignId)
  $dir = Join-Path $DataDirPath ('exports\' + $DesignId)
  if (-not (Test-Path -LiteralPath $dir -PathType Container)) { return @() }
  $items = @(Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.Name } | Sort-Object)
  return $items
}

function Get-EntriesText {
  param([string[]]$Entries)
  if ($null -eq $Entries -or $Entries.Count -eq 0) { return '' }
  return ($Entries -join ',')
}

function Push-File {
  param([string]$DataDirPath, [string]$RelativePath, [string]$ExpectedContent)
  $full = Join-Path $DataDirPath ($RelativePath -replace '/', '\')
  $exists = Test-Path -LiteralPath $full -PathType Leaf
  $content = ''
  if ($exists) { $content = [System.IO.File]::ReadAllText($full) }
  return [pscustomobject]@{ exists = $exists; content = $content; path = $full }
}

$sentinelBody = 'G04 PROBE-BODY-SENTINEL*'
$expectedCors = 'http://fredoapp.localhost'

if ($Action -eq 'SelfTest') {
  $selftestFail = $false
  # comparator positive leg
  $script:CasePassed = 0; $script:CaseFailed = 0
  $posOut = Compare-Value -Name 'selftest-positive' -Expected 'same' -Actual 'same'
  $posOk = ($script:CasePassed -eq 1) -and ($script:CaseFailed -eq 0)
  Write-Output ('SELFTEST_COMPARATOR_POSITIVE=' + $posOk)
  # comparator corrupted-input negative leg: must report FAIL with both values
  $script:CasePassed = 0; $script:CaseFailed = 0
  $negOut = Compare-Value -Name 'selftest-negative' -Expected 'expected' -Actual 'corrupted'
  $negText = [string]($negOut -join ' ')
  $negOk = ($script:CaseFailed -eq 1) -and ($script:CasePassed -eq 0) -and ($negText -match 'FAIL expected=\[expected\] actual=\[corrupted\]')
  Write-Output ('SELFTEST_COMPARATOR_NEGATIVE=' + $negOk)
  if (-not $posOk -or -not $negOk) { $selftestFail = $true }
  # JSON string escaping round-trip (quotes, backslash, control char)
  $raw = 'a"b\c' + [char]1 + 'd'
  $escaped = ConvertTo-JsonString $raw
  $roundTrip = ''
  try {
    $obj = ('{"v":' + $escaped + '}') | ConvertFrom-Json
    $roundTrip = [string]$obj.v
  } catch {
    $roundTrip = 'parse-error'
  }
  $jsonOk = ($roundTrip -eq $raw)
  Write-Output ('SELFTEST_JSON_ESCAPE=' + $jsonOk)
  if (-not $jsonOk) { $selftestFail = $true }
  # loopback listener control (as the existing probe's -Action SelfTest)
  $listener = $null
  $netOk = $false
  try {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $probePort = [int]$listener.LocalEndpoint.Port
    $conns = @(Get-NetTCPConnection -LocalPort $probePort -State Listen -ErrorAction SilentlyContinue | Where-Object { [int]$_.OwningProcess -eq $PID })
    if ($conns.Count -ge 1) { $netOk = $true }
    Write-Output ('SELFTEST_PORT=' + $probePort + ' local=' + $(if ($conns.Count -ge 1) { [string]$conns[0].LocalAddress } else { 'none' }))
  } catch {
    Write-Output ('SELFTEST_ERROR=' + $_.Exception.Message)
  } finally {
    if ($null -ne $listener) { try { $listener.Stop() } catch { } }
  }
  Write-Output ('SELFTEST_NETWORK=' + $netOk)
  if (-not $netOk) { $selftestFail = $true }
  if ($selftestFail) {
    Write-Output 'SELFTEST=fail'
    exit 2
  }
  Write-Output ('SELFTEST=pass positive=true negative=true pid=' + $PID)
  exit 0
}

# ---------------------------------------------------------------------------
# Action: ExportMatrix (live route matrix against the staged binary)
# ---------------------------------------------------------------------------

$runId = [DateTime]::UtcNow.ToString('yyyyMMddHHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
if ($RunLabel) { $runId = $RunLabel + '-' + $runId }
$runDir = Join-Path $DataDirRoot $runId
[void](New-Item -ItemType Directory -Path $runDir -Force)

$exeExists = Test-Path -LiteralPath $Exe -PathType Leaf
Write-Output ('EXE=' + $Exe)
Write-Output ('EXE_EXISTS=' + $exeExists)
Write-Output ('DATA_DIR=' + $runDir)
if (-not $exeExists) {
  Write-Output 'RESULT=blocked EXE_EXISTS=false'
  exit 1
}
$exeSha = (Get-FileHash -LiteralPath $Exe -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Output ('EXE_SHA256=' + $exeSha)

$script:MatrixError = ''

function Invoke-SeededRun {
  param([string]$DataDirPath, [string]$DesignName, [scriptblock]$Body)
  $port = Get-FreeLoopbackPort
  $token = 'probe-token-' + [guid]::NewGuid().ToString('N')
  Write-Output ('RUN_LABEL=' + (Split-Path -Leaf $DataDirPath))
  Write-Output ('PORT=' + $port)
  $proc = $null
  try {
    $proc = Start-ProbeBackend -ExePath $Exe -DataDirPath $DataDirPath -Port $port -Token $token
    & $Body $port $token $DataDirPath
  } finally {
    Stop-ProbeBackend -Process $proc
  }
}

function Run-Matrix {
  param([int]$Port, [string]$Token, [string]$DataDirPath)

  function Check-Status {
    param([string]$Name, $Response, [int]$ExpectedStatus)
    $actual = ''
    if ($Response.error) { $actual = 'error=' + $Response.error } else { $actual = [string]$Response.status }
    return (Compare-Value -Name $Name -Expected ([string]$ExpectedStatus) -Actual $actual)
  }

  function Check-ErrorCode {
    param([string]$Name, $Response, [string]$ExpectedCode)
    $actual = 'unparsed'
    if ($Response.body -match '"error_code"\s*:\s*"([^"]*)"') { $actual = $Matches[1] }
    return (Compare-Value -Name $Name -Expected $ExpectedCode -Actual $actual)
  }

  # ---- control: health reachable, no token -> 401 ---------------------------------
  $r = Send-ProbeHttp -Port $Port -Method 'GET' -Path '/api/health' -Token ''
  [void](Check-Status -Name 'health-no-token-status' -Response $r -ExpectedStatus 401)
  [void](Check-ErrorCode -Name 'health-no-token-code' -Response $r -ExpectedCode 'unauthorized')
  $r = Send-ProbeHttp -Port $Port -Method 'GET' -Path '/api/health' -Token $Token
  [void](Check-Status -Name 'health-with-token-status' -Response $r -ExpectedStatus 200)

  # ---- preflight control (OPTIONS 204, no token) ----------------------------------
  $r = Send-ProbeHttp -Port $Port -Method 'OPTIONS' -Path '/api/exports/write' -Token ''
  [void](Check-Status -Name 'preflight-status' -Response $r -ExpectedStatus 204)
  $corsOk = ($r.cors -eq $expectedCors) -or ($r.cors -eq 'fredoapp://localhost')
  [void](Compare-Value -Name 'preflight-cors' -Expected $expectedCors -Actual $r.cors)

  $designId = 'default'
  if ($DataDirPath -match 'seeded-blaster') { $designId = 'blink-blaster' }

  # ---- F-80: valid write ----------------------------------------------------------
  $validBody = '{"export_id":"export-probe-1","files":[' +
    '{"path":"gerber/F_Cu.gbr","content":' + (ConvertTo-JsonString $sentinelBody) + '},' +
    '{"path":"bom.csv","content":"ref,val"},' +
    '{"path":"pick_and_place.csv","content":"ref,val"}]}'
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $validBody
  [void](Check-Status -Name 'write-valid-status' -Response $r -ExpectedStatus 200)
  $did = 'unparsed'; if ($r.body -match '"design_id"\s*:\s*"([^"]*)"') { $did = $Matches[1] }
  [void](Compare-Value -Name 'write-valid-design-id' -Expected $designId -Actual $did)
  $eid = 'unparsed'; if ($r.body -match '"export_id"\s*:\s*"([^"]*)"') { $eid = $Matches[1] }
  [void](Compare-Value -Name 'write-valid-export-id' -Expected 'export-probe-1' -Actual $eid)
  $fc = 'unparsed'; if ($r.body -match '"file_count"\s*:\s*([0-9]+)') { $fc = $Matches[1] }
  [void](Compare-Value -Name 'write-valid-file-count' -Expected '3' -Actual $fc)
  $filesJson = 'unparsed'; if ($r.body -match '"files"\s*:\s*(\[[^\]]*\])') { $filesJson = ($Matches[1] -replace '\s', '') }
  [void](Compare-Value -Name 'write-valid-files-order' -Actual $filesJson -Expected '["gerber/F_Cu.gbr","bom.csv","pick_and_place.csv"]')
  [void](Compare-Value -Name 'write-valid-cors' -Expected $expectedCors -Actual $r.cors)
  $varyOk = Test-Contains -Haystack $r.vary -Needle 'Origin'
  [void](Compare-Value -Name 'write-valid-vary' -Expected 'true' -Actual ([string]$varyOk))
  $f1 = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-1/gerber/F_Cu.gbr') -ExpectedContent $sentinelBody
  [void](Compare-Value -Name 'write-valid-gerber-exists' -Expected 'true' -Actual ([string]$f1.exists))
  [void](Compare-Value -Name 'write-valid-gerber-content' -Expected $sentinelBody -Actual $f1.content)
  $f2 = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-1/bom.csv') -ExpectedContent 'ref,val'
  [void](Compare-Value -Name 'write-valid-bom-exists' -Expected 'true' -Actual ([string]$f2.exists))
  $f3 = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-1/pick_and_place.csv') -ExpectedContent 'ref,val'
  [void](Compare-Value -Name 'write-valid-pnp-exists' -Expected 'true' -Actual ([string]$f3.exists))

  # ---- F-80: client-supplied design_id ignored ------------------------------------
  $ignoredBody = '{"design_id":"evil","export_id":"export-probe-2","files":[' +
    '{"path":"bom.csv","content":"first"},{"path":"pick_and_place.csv","content":"pnp-keep"}]}'
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $ignoredBody
  [void](Check-Status -Name 'write-client-design-status' -Response $r -ExpectedStatus 200)
  $did = 'unparsed'; if ($r.body -match '"design_id"\s*:\s*"([^"]*)"') { $did = $Matches[1] }
  [void](Compare-Value -Name 'write-client-design-id-ignored' -Expected $designId -Actual $did)
  $evilDir = Join-Path $DataDirPath 'exports\evil'
  [void](Compare-Value -Name 'write-client-design-no-evil-dir' -Expected 'false' -Actual ([string](Test-Path -LiteralPath $evilDir)))

  # ---- F-80: repeated export_id overwrites same paths, keeps siblings ------------
  $repeatBody = '{"export_id":"export-probe-2","files":[' +
    '{"path":"bom.csv","content":"second"},{"path":"gerber/F_Cu.gbr","content":"gbr-2"}]}'
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $repeatBody
  [void](Check-Status -Name 'write-repeat-status' -Response $r -ExpectedStatus 200)
  $fb = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-2/bom.csv') -ExpectedContent 'second'
  [void](Compare-Value -Name 'write-repeat-bom-overwritten' -Expected 'second' -Actual $fb.content)
  $fp = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-2/pick_and_place.csv') -ExpectedContent 'pnp-keep'
  [void](Compare-Value -Name 'write-repeat-sibling-kept' -Expected 'pnp-keep' -Actual $fp.content)
  $fg = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-2/gerber/F_Cu.gbr') -ExpectedContent 'gbr-2'
  [void](Compare-Value -Name 'write-repeat-new-file' -Expected 'gbr-2' -Actual $fg.content)

  # ---- F-80: empty content accepted -----------------------------------------------
  $emptyContentBody = '{"export_id":"export-probe-empty","files":[{"path":"empty.txt","content":""}]}'
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $emptyContentBody
  [void](Check-Status -Name 'write-empty-content-status' -Response $r -ExpectedStatus 200)
  $fe = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-empty/empty.txt') -ExpectedContent ''
  [void](Compare-Value -Name 'write-empty-content-exists' -Expected 'true' -Actual ([string]$fe.exists))
  [void](Compare-Value -Name 'write-empty-content-bytes' -Expected '0' -Actual ([string]([System.IO.FileInfo]::new($fe.path).Length)))

  # ---- F-80: boundary-valid export id (64 chars) + 64 files accepted ---------------
  $maxId = 'e' * 64
  $fileEntries = New-Object System.Collections.Generic.List[string]
  for ($i = 0; $i -lt 64; $i++) { $fileEntries.Add('{"path":"f' + $i + '.csv","content":"' + $i + '"}') }
  $limitsBody = '{"export_id":"' + $maxId + '","files":[' + ($fileEntries -join ',') + ']}'
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $limitsBody
  [void](Check-Status -Name 'write-limits-status' -Response $r -ExpectedStatus 200)
  $fc = 'unparsed'; if ($r.body -match '"file_count"\s*:\s*([0-9]+)') { $fc = $Matches[1] }
  [void](Compare-Value -Name 'write-limits-file-count' -Expected '64' -Actual $fc)

  # ---- F-80: boundary-valid 512-char path accepted ---------------------------------
  # A 512-char POSIX path split across segments each under the Windows 255-char component
  # limit (251 + 1 + 251 + 1 + 8 = 512): a single 512-char component exceeds NTFS's limit
  # and is a filesystem failure (500), not a containment-boundary reading.
  $path512 = ('a' * 251) + '/' + ('b' * 251) + '/file.csv'
  $path512Body = '{"export_id":"export-probe-path512","files":[{"path":"' + $path512 + '","content":"max"}]}'
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $path512Body
  [void](Check-Status -Name 'write-path512-status' -Response $r -ExpectedStatus 200)
  $f512 = Push-File -DataDirPath $DataDirPath -RelativePath ('exports/' + $designId + '/export-probe-path512/' + $path512) -ExpectedContent 'max'
  [void](Compare-Value -Name 'write-path512-exists' -Expected 'true' -Actual ([string]$f512.exists))

  # ---- F-81: bearer gate refusals --------------------------------------------------
  $snapshot = Get-ExportDirEntries -DataDirPath $DataDirPath -DesignId $designId
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token '' -Body $validBody
  [void](Check-Status -Name 'write-no-token-status' -Response $r -ExpectedStatus 401)
  [void](Check-ErrorCode -Name 'write-no-token-code' -Response $r -ExpectedCode 'unauthorized')
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token 'wrong-token' -Body $validBody
  [void](Check-Status -Name 'write-wrong-token-status' -Response $r -ExpectedStatus 401)
  [void](Check-ErrorCode -Name 'write-wrong-token-code' -Response $r -ExpectedCode 'unauthorized')
  $after = Get-ExportDirEntries -DataDirPath $DataDirPath -DesignId $designId
  [void](Compare-Value -Name 'auth-refusal-no-new-entry' -Expected (Get-EntriesText $snapshot) -Actual (Get-EntriesText $after))

  # ---- F-82: request-shape / containment refusals ----------------------------------
  $snapshot = Get-ExportDirEntries -DataDirPath $DataDirPath -DesignId $designId

  function Test-Refused {
    param([string]$Name, [string]$BodyText, [string]$ExpectedCode = 'invalid_request')
    $resp = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body $BodyText
    [void](Check-Status -Name ($Name + '-status') -Response $resp -ExpectedStatus 400)
    [void](Check-ErrorCode -Name ($Name + '-code') -Response $resp -ExpectedCode $ExpectedCode)
  }

  # export_id shapes
  Test-Refused -Name 'refuse-id-missing' -BodyText '{"files":[{"path":"bom.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-id-empty' -BodyText '{"export_id":"","files":[{"path":"bom.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-id-uppercase' -BodyText '{"export_id":"Export-1","files":[{"path":"bom.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-id-leading-hyphen' -BodyText '{"export_id":"-lead","files":[{"path":"bom.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-id-65-chars' -BodyText ('{"export_id":"' + ('a' * 65) + '","files":[{"path":"bom.csv","content":"x"}]}')
  Test-Refused -Name 'refuse-id-non-string' -BodyText '{"export_id":123,"files":[{"path":"bom.csv","content":"x"}]}'

  # files shapes
  Test-Refused -Name 'refuse-files-missing' -BodyText '{"export_id":"export-probe-bad-files"}'
  Test-Refused -Name 'refuse-files-empty' -BodyText '{"export_id":"export-probe-bad-files","files":[]}'
  Test-Refused -Name 'refuse-files-not-array' -BodyText '{"export_id":"export-probe-bad-files","files":{"path":"bom.csv","content":"x"}}'
  $sixtyFive = New-Object System.Collections.Generic.List[string]
  for ($i = 0; $i -lt 65; $i++) { $sixtyFive.Add('{"path":"f' + $i + '.csv","content":"' + $i + '"}') }
  Test-Refused -Name 'refuse-files-65-entries' -BodyText ('{"export_id":"export-probe-bad-files","files":[' + ($sixtyFive -join ',') + ']}')

  # entry shapes
  Test-Refused -Name 'refuse-entry-not-object' -BodyText '{"export_id":"export-probe-bad-entry","files":["bom.csv"]}'
  Test-Refused -Name 'refuse-entry-missing-path' -BodyText '{"export_id":"export-probe-bad-entry","files":[{"content":"x"}]}'
  Test-Refused -Name 'refuse-entry-path-non-string' -BodyText '{"export_id":"export-probe-bad-entry","files":[{"path":7,"content":"x"}]}'
  Test-Refused -Name 'refuse-entry-missing-content' -BodyText '{"export_id":"export-probe-bad-entry","files":[{"path":"bom.csv"}]}'
  Test-Refused -Name 'refuse-entry-content-non-string' -BodyText '{"export_id":"export-probe-bad-entry","files":[{"path":"bom.csv","content":7}]}'

  # containment vectors
  Test-Refused -Name 'refuse-path-empty' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"","content":"x"}]}'
  Test-Refused -Name 'refuse-path-leading-slash' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"/abs/file.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-dotdot' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"../escape.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-nested-dotdot' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"a/../../escape.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-dot-segment' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"a/./b.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-empty-segment' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"a//b.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-trailing-slash' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"a/","content":"x"}]}'
  Test-Refused -Name 'refuse-path-backslash' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"a\\b.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-colon-drive' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"C:evil.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-colon-ads' -BodyText '{"export_id":"export-probe-escape","files":[{"path":"a:b.csv","content":"x"}]}'
  Test-Refused -Name 'refuse-path-513-chars' -BodyText ('{"export_id":"export-probe-escape","files":[{"path":"' + ('a' * 509) + '.csv","content":"x"}]}')
  Test-Refused -Name 'refuse-path-control-char' -BodyText ('{"export_id":"export-probe-escape","files":[{"path":' + (ConvertTo-JsonString ('a' + [char]1 + 'b.csv')) + ',"content":"x"}]}')
  Test-Refused -Name 'refuse-path-duplicate' -BodyText '{"export_id":"export-probe-dup","files":[{"path":"bom.csv","content":"1"},{"path":"bom.csv","content":"2"}]}'

  $after = Get-ExportDirEntries -DataDirPath $DataDirPath -DesignId $designId
  [void](Compare-Value -Name 'refusals-no-new-entry' -Expected (Get-EntriesText $snapshot) -Actual (Get-EntriesText $after))

  # ---- F-83: malformed / wrong method / wrong path / oversize / fs failure --------
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body '{not json'
  [void](Check-Status -Name 'write-malformed-json-status' -Response $r -ExpectedStatus 400)
  [void](Check-ErrorCode -Name 'write-malformed-json-code' -Response $r -ExpectedCode 'invalid_request')

  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body ''
  [void](Check-Status -Name 'write-empty-body-status' -Response $r -ExpectedStatus 400)
  [void](Check-ErrorCode -Name 'write-empty-body-code' -Response $r -ExpectedCode 'invalid_request')

  $r = Send-ProbeHttp -Port $Port -Method 'GET' -Path '/api/exports/write' -Token $Token
  [void](Check-Status -Name 'write-get-method-404' -Response $r -ExpectedStatus 404)
  [void](Check-ErrorCode -Name 'write-get-method-404-code' -Response $r -ExpectedCode 'not_found')

  $r = Send-ProbeHttp -Port $Port -Method 'GET' -Path '/api/exports/nope' -Token $Token
  [void](Check-Status -Name 'write-unknown-route-404' -Response $r -ExpectedStatus 404)
  [void](Check-ErrorCode -Name 'write-unknown-route-404-code' -Response $r -ExpectedCode 'not_found')

  $over = Send-OversizeHead -Port $Port -Token $Token
  [void](Compare-Value -Name 'write-payload-too-large-status' -Expected '413' -Actual ([string]$over.status))
  $tooLargeOk = Test-Contains -Haystack $over.body -Needle 'payload_too_large'
  [void](Compare-Value -Name 'write-payload-too-large-code' -Expected 'true' -Actual ([string]$tooLargeOk))

  # filesystem-failure lever: a directory where the request writes a file
  $fsExportDir = Join-Path $DataDirPath ('exports\' + $designId + '\export-probe-fs')
  [void](New-Item -ItemType Directory -Path (Join-Path $fsExportDir 'bom.csv') -Force)
  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body '{"export_id":"export-probe-fs","files":[{"path":"bom.csv","content":"x"}]}'
  [void](Check-Status -Name 'write-fs-failure-status' -Response $r -ExpectedStatus 500)
  [void](Check-ErrorCode -Name 'write-fs-failure-code' -Response $r -ExpectedCode 'internal_error')

  $r = Send-ProbeHttp -Port $Port -Method 'POST' -Path '/api/exports/write' -Token $Token -Body '{"export_id":"export-probe-after-500","files":[{"path":"bom.csv","content":"ok"}]}'
  [void](Check-Status -Name 'write-after-500-status' -Response $r -ExpectedStatus 200)

  # ---- F-84: access log ------------------------------------------------------------
  $logPath = Join-Path $DataDirPath 'backend-access.log'
  $logExists = Test-Path -LiteralPath $logPath -PathType Leaf
  Write-Output ('ACCESS_LOG=' + $logPath)
  [void](Compare-Value -Name 'access-log-exists' -Expected 'true' -Actual ([string]$logExists))
  if ($logExists) {
    $raw = @(Get-Content -LiteralPath $logPath -ErrorAction Stop)
    $lines = @($raw | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_.Length -gt 0 })
    $malformed = 0; $nonApi = 0; $external = 0
    foreach ($line in $lines) {
      $parts = @($line -split '\s+')
      if ($parts.Count -ne 3) { $malformed++; continue }
      $p = $parts[1]
      if (-not ($p.StartsWith('/api') -or $p -eq '/')) { $nonApi++ }
      if ($line -match 'https?://' -and $line -notmatch '127\.0\.0\.1' -and $line -notmatch 'localhost') { $external++ }
    }
    $logText = ($lines -join "`n")
    Write-Output ('ACCESS_LINES=' + $lines.Count)
    Write-Output ('ACCESS_MALFORMED=' + $malformed)
    Write-Output ('ACCESS_NON_API=' + $nonApi)
    Write-Output ('ACCESS_EXTERNAL=' + $external)
    $tokenHits = 0; if ($logText.Contains($Token)) { $tokenHits = 1 }
    $bodyHits = 0; if ($logText.Contains('PROBE-BODY-SENTINEL')) { $bodyHits = 1 }
    Write-Output ('TOKEN_HITS=' + $tokenHits)
    Write-Output ('BODY_HITS=' + $bodyHits)
    [void](Compare-Value -Name 'access-log-malformed-zero' -Expected '0' -Actual ([string]$malformed))
    [void](Compare-Value -Name 'access-log-non-api-zero' -Expected '0' -Actual ([string]$nonApi))
    [void](Compare-Value -Name 'access-log-external-zero' -Expected '0' -Actual ([string]$external))
    [void](Compare-Value -Name 'access-log-token-hits-zero' -Expected '0' -Actual ([string]$tokenHits))
    [void](Compare-Value -Name 'access-log-body-hits-zero' -Expected '0' -Actual ([string]$bodyHits))
    foreach ($expectedLine in @(
      'POST /api/exports/write 200',
      'POST /api/exports/write 401',
      'POST /api/exports/write 400',
      'POST /api/exports/write 500',
      'GET /api/exports/write 404',
      'GET /api/exports/nope 404',
      'OPTIONS /api/exports/write 204',
      'UNKNOWN / 413',
      'GET /api/health 401'
    )) {
      $present = Test-Contains -Haystack $logText -Needle $expectedLine
      [void](Compare-Value -Name ('access-log-line-' + ($expectedLine -replace '[^A-Za-z0-9]+', '-')) -Expected 'true' -Actual ([string]$present))
    }
  }
  # server is still alive after the whole matrix
  $r = Send-ProbeHttp -Port $Port -Method 'GET' -Path '/api/health' -Token $Token
  [void](Check-Status -Name 'final-health-status' -Response $r -ExpectedStatus 200)
}

try {
  $seededDir = Join-Path $runDir 'seeded-blaster'
  [void](New-Item -ItemType Directory -Path $seededDir -Force)
  Write-DesignSeed -DataDirPath $seededDir -DesignName 'Blink Blaster'
  Invoke-SeededRun -DataDirPath $seededDir -DesignName 'Blink Blaster' -Body {
    param($p, $t, $d)
    Run-Matrix -Port $p -Token $t -DataDirPath $d
  }

  # fallback design id: fresh dir with no designs/default.json -> 'default'
  $fallbackDir = Join-Path $runDir 'fallback-default'
  [void](New-Item -ItemType Directory -Path $fallbackDir -Force)
  Invoke-SeededRun -DataDirPath $fallbackDir -DesignName '' -Body {
    param($p, $t, $d)
    $fallbackBody = '{"export_id":"export-fallback-1","files":[{"path":"bom.csv","content":"fallback"}]}'
    $resp = Send-ProbeHttp -Port $p -Method 'POST' -Path '/api/exports/write' -Token $t -Body $fallbackBody
    $actualStatus = [string]$resp.status
    if ($resp.error) { $actualStatus = 'error=' + $resp.error }
    [void](Compare-Value -Name 'fallback-default-status' -Expected '200' -Actual $actualStatus)
    $respDesign = 'unparsed'
    if ($resp.body -match '"design_id"\s*:\s*"([^"]*)"') { $respDesign = $Matches[1] }
    [void](Compare-Value -Name 'fallback-default-design-id' -Expected 'default' -Actual $respDesign)
    $bf = Push-File -DataDirPath $d -RelativePath 'exports/default/export-fallback-1/bom.csv' -ExpectedContent 'fallback'
    [void](Compare-Value -Name 'fallback-default-file-exists' -Expected 'true' -Actual ([string]$bf.exists))
  }
} catch {
  Write-Output ('HARNESS_ERROR=' + $_.Exception.Message)
  Write-Output ('RESULT=fail-error PASSED=' + $script:CasePassed + ' FAILED=' + $script:CaseFailed)
  exit 2
}

if ($script:CaseFailed -eq 0) {
  Write-Output ('RESULT=pass PASSED=' + $script:CasePassed + ' FAILED=0')
  exit 0
}
Write-Output ('RESULT=fail PASSED=' + $script:CasePassed + ' FAILED=' + $script:CaseFailed)
exit 1
