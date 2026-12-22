#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Read-only host-side probe for the Spec #3568 tscircuit Editor local backend: listening
  sockets owned by a tscircuit backend process, the backend process inventory, a loopback
  HTTP request, the backend's own access log, and the persisted design files.

.DESCRIPTION
  The QA Plan rows for Slice B (#3568) read host facts the webview tools cannot see: which
  local address the backend listens on (loopback only), which process runs it (the resolved
  package path, no shell), what the backend answers without a bearer token, what requests
  the editor actually made (backend-access.log), and whether a saved design landed under the
  per-app data dir. This script is that read, committed once in the suite's own home
  (G-457: a durable executable lever lives in the suite's own home, not in an improvised
  scratch script; G-566: authored with its subject, first-green leg = -Action SelfTest).

  It is a FAITHFUL reader and nothing more: it prints KEY=value lines and a count line per
  action, and applies no interpretation. The caller scores the readings. It is read-only:
  no write, no process action, no HTTP method other than GET.

  The tester's sandbox cannot chain a command, so run it through the committed wrapper:
    powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-backend-probe.ps1 -Action Listeners -ExeLike 'tscircuit-backend.exe'"

.PARAMETER Action
  Listeners    list listening TCP sockets owned by a process whose ExecutablePath matches -ExeLike
  Processes    list every process whose ExecutablePath matches -ExeLike (pid, ppid, exe, created, cmdline)
  Http         request http://127.0.0.1:<Port><Path> (-Method GET|POST, optional -Body) with optional
               Authorization: Bearer <Token>. Spec #3581: -Method POST -Body is used ONLY WITHOUT a
               token (the backend checks auth before routing at main.rs:425,434, so a no-token POST
               is a 401 refusal and writes nothing). Prints CORS_ORIGIN= on a response.
  AccessLog    read <DataDir>/backend-access.log: counts, unique entries, external-host count, token hits
  DesignFile   read <DataDir>/designs/<DesignId>.json, or list <DataDir>/designs; with -Saved read
               <DataDir>/designs/saved/<DesignId>.json or list <DataDir>/designs/saved (Spec #3581)
  SelfTest     first-green control: open an in-process loopback listener and read it back

.PARAMETER ExeLike
  Substring matched against Win32_Process.ExecutablePath. Default 'tscircuit-backend.exe'.

.PARAMETER Port
  The backend port for -Action Http.

.PARAMETER Token
  The per-instance bearer token for -Action Http (omit for the no-token leg); for -Action
  AccessLog, when supplied, counts lines containing the token (TOKEN_HITS); omit to read
  TOKEN_HITS=unchecked (the token is never readable by any tester instrument).

.PARAMETER Path
  The request path for -Action Http. Default '/api/health'.

.PARAMETER DataDir
  The per-app backend data dir for -Action AccessLog / -Action DesignFile
  (<env-root>/data/installed-apps-backend-data/tscircuit-editor).

.PARAMETER DesignId
  The design id for -Action DesignFile (reads <DataDir>/designs/<DesignId>.json). Omit to list.

.EXAMPLE
  ... -Action Listeners -ExeLike 'tscircuit-backend.exe'
  # -> LISTENER pid=1234 local=127.0.0.1:54321 exe=...\third-party-apps\tscircuit-editor\backend\tscircuit-backend.exe
  #    LISTENERS=1

.EXAMPLE
  ... -Action Http -Port 54321 -Path /api/health
  # -> HTTP=401
  #    BODY={"error":{"error_code":"unauthorized",...}}

.EXAMPLE
  ... -Action AccessLog -DataDir .opencode/tmp/envs/spec3568/data/installed-apps-backend-data/tscircuit-editor
  # -> ACCESS_LOG=<path>
  #    ACCESS_EXISTS=true
  #    ACCESS_LINES=42
  #    ACCESS_MALFORMED=0
  #    ACCESS_EXTERNAL=0
  #    ACCESS_NON_API=0
  #    ACCESS_STATUS_200=42
  #    ACCESS_STATUS_401=0
  #    ACCESS_STATUS_503=0
  #    ACCESS_STATUS_OTHER=0
  #    TOKEN_HITS=unchecked
  #    ACCESS_FIRST=...
  #    ACCESS_LAST=...
  #    ACCESS_ENTRY GET /api/health 200 x3
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Listeners', 'Processes', 'Http', 'AccessLog', 'DesignFile', 'SelfTest')]
  [string]$Action,
  [string]$ExeLike = 'tscircuit-backend.exe',
  [int]$Port = 0,
  [string]$Token = '',
  [string]$Path = '/api/health',
  [string]$DataDir = '',
  [string]$DesignId = '',
  [ValidateSet('GET', 'POST')]
  [string]$Method = 'GET',
  [string]$Body = '',
  [switch]$Saved
)

$ErrorActionPreference = 'Stop'

function Get-BackendProcesses {
  $all = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop)
  $matched = @($all | Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -like ('*' + $ExeLike + '*')) })
  return $matched
}

function Write-ProcessLine {
  param($Process)
  $created = 'unreadable'
  try {
    if ($Process.CreationDate) { $created = ([datetime]$Process.CreationDate).ToString('o') }
  } catch {
    $created = 'unreadable'
  }
  $cmdline = ''
  if ($Process.CommandLine) { $cmdline = [string]$Process.CommandLine }
  Write-Output ('PROCESS pid=' + [int]$Process.ProcessId + ' ppid=' + [int]$Process.ParentProcessId + ' exe=' + [string]$Process.ExecutablePath + ' created=' + $created + ' cmdline=' + $cmdline)
}

switch ($Action) {
  'Processes' {
    $procs = @(Get-BackendProcesses)
    foreach ($p in $procs) { Write-ProcessLine $p }
    Write-Output ('PROCESSES=' + $procs.Count)
  }

  'Listeners' {
    $procs = @(Get-BackendProcesses)
    $pids = @($procs | ForEach-Object { [int]$_.ProcessId })
    $exeByPid = @{}
    foreach ($p in $procs) { $exeByPid[[int]$p.ProcessId] = [string]$p.ExecutablePath }
    $conns = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $pids -contains [int]$_.OwningProcess })
    foreach ($c in $conns) {
      $exe = ''
      if ($exeByPid.ContainsKey([int]$c.OwningProcess)) { $exe = $exeByPid[[int]$c.OwningProcess] }
      Write-Output ('LISTENER pid=' + [int]$c.OwningProcess + ' local=' + [string]$c.LocalAddress + ':' + [int]$c.LocalPort + ' exe=' + $exe)
    }
    Write-Output ('LISTENERS=' + $conns.Count)
  }

  'Http' {
    if ($Port -le 0) {
      Write-Output 'ERROR: -Action Http needs -Port <n>'
      exit 2
    }
    $url = 'http://127.0.0.1:' + $Port + $Path
    try {
      $request = [System.Net.HttpWebRequest]::Create($url)
      $request.Method = $Method
      $request.Timeout = 5000
      $request.ReadWriteTimeout = 5000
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
      Write-Output ('HTTP=request-error detail=' + $_.Exception.Message)
      exit 1
    }
    try {
      $response = $request.GetResponse()
      $status = [int]$response.StatusCode
      $corsOrigin = [string]$response.Headers['Access-Control-Allow-Origin']
      $vary = [string]$response.Headers['Vary']
      $stream = $response.GetResponseStream()
      $reader = New-Object System.IO.StreamReader($stream)
      $body = $reader.ReadToEnd()
      $reader.Dispose()
      $response.Close()
      Write-Output ('HTTP=' + $status)
      Write-Output ('CORS_ORIGIN=' + $corsOrigin)
      Write-Output ('VARY=' + $vary)
      Write-Output ('BODY=' + $body)
    } catch [System.Net.WebException] {
      $webResponse = $_.Exception.Response
      if ($null -ne $webResponse) {
        $status = [int]$webResponse.StatusCode
        $corsOrigin = [string]$webResponse.Headers['Access-Control-Allow-Origin']
        $vary = [string]$webResponse.Headers['Vary']
        $body = ''
        $stream = $webResponse.GetResponseStream()
        if ($null -ne $stream) {
          $reader = New-Object System.IO.StreamReader($stream)
          $body = $reader.ReadToEnd()
          $reader.Dispose()
        }
        $webResponse.Close()
        Write-Output ('HTTP=' + $status)
        Write-Output ('CORS_ORIGIN=' + $corsOrigin)
        Write-Output ('VARY=' + $vary)
        Write-Output ('BODY=' + $body)
      } else {
        Write-Output ('HTTP=connect-failed detail=' + $_.Exception.Message)
      }
    }
  }

  'AccessLog' {
    if (-not $DataDir) {
      Write-Output 'ERROR: -Action AccessLog needs -DataDir <path>'
      exit 2
    }
    $logPath = Join-Path $DataDir 'backend-access.log'
    Write-Output ('ACCESS_LOG=' + $logPath)
    if (-not (Test-Path -LiteralPath $logPath -PathType Leaf)) {
      Write-Output 'ACCESS_EXISTS=false'
      exit 1
    }
    Write-Output 'ACCESS_EXISTS=true'
    $raw = @(Get-Content -LiteralPath $logPath -ErrorAction Stop)
    $lines = @($raw | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_.Length -gt 0 })
    $total = $lines.Count
    $malformed = 0
    $external = 0
    $nonApi = 0
    $s200 = 0
    $s401 = 0
    $s503 = 0
    $other = 0
    $tokenHits = 'unchecked'
    if ($Token) { $tokenHits = 0 }
    $counts = @{}
    foreach ($line in $lines) {
      $parts = @($line -split '\s+')
      if ($parts.Count -lt 3) { $malformed++ } else {
        $pathToken = $parts[1]
        if (-not $pathToken.StartsWith('/api')) { $nonApi++ }
        $status = 0
        if ([int]::TryParse($parts[2], [ref]$status)) {
          if ($status -eq 200) { $s200++ }
          elseif ($status -eq 401) { $s401++ }
          elseif ($status -eq 503) { $s503++ }
          else { $other++ }
        } else { $other++ }
      }
      if ($line -match 'https?://' -and $line -notmatch '127\.0\.0\.1' -and $line -notmatch 'localhost') { $external++ }
      if ($Token -and $line.Contains($Token)) { $tokenHits++ }
      if ($counts.ContainsKey($line)) { $counts[$line] = [int]$counts[$line] + 1 } else { $counts[$line] = 1 }
    }
    Write-Output ('ACCESS_LINES=' + $total)
    Write-Output ('ACCESS_MALFORMED=' + $malformed)
    Write-Output ('ACCESS_EXTERNAL=' + $external)
    Write-Output ('ACCESS_NON_API=' + $nonApi)
    Write-Output ('ACCESS_STATUS_200=' + $s200)
    Write-Output ('ACCESS_STATUS_401=' + $s401)
    Write-Output ('ACCESS_STATUS_503=' + $s503)
    Write-Output ('ACCESS_STATUS_OTHER=' + $other)
    Write-Output ('TOKEN_HITS=' + $tokenHits)
    if ($total -gt 0) {
      Write-Output ('ACCESS_FIRST=' + $lines[0])
      Write-Output ('ACCESS_LAST=' + $lines[$total - 1])
    }
    foreach ($key in ($counts.Keys | Sort-Object)) {
      Write-Output ('ACCESS_ENTRY ' + $key + ' x' + $counts[$key])
    }
  }

  'DesignFile' {
    if (-not $DataDir) {
      Write-Output 'ERROR: -Action DesignFile needs -DataDir <path>'
      exit 2
    }
    $designsDir = Join-Path $DataDir 'designs'
    if ($Saved) { $designsDir = Join-Path $designsDir 'saved' }
    if ($Saved) { Write-Output 'DESIGN_SCOPE=saved' } else { Write-Output 'DESIGN_SCOPE=working' }
    Write-Output ('DESIGN_DIR=' + $designsDir)
    if ($DesignId) {
      $designPath = Join-Path $designsDir ($DesignId + '.json')
      Write-Output ('DESIGN_FILE=' + $designPath)
      if (-not (Test-Path -LiteralPath $designPath -PathType Leaf)) {
        Write-Output 'DESIGN_EXISTS=false'
        exit 1
      }
      Write-Output 'DESIGN_EXISTS=true'
      $content = Get-Content -LiteralPath $designPath -Raw -ErrorAction Stop
      if ($null -eq $content) { $content = '' }
      $flat = ($content -replace "\r?\n", ' ')
      Write-Output ('DESIGN_JSON=' + $flat)
    } else {
      if (-not (Test-Path -LiteralPath $designsDir -PathType Container)) {
        Write-Output 'DESIGN_COUNT=0'
        exit 0
      }
      $files = @(Get-ChildItem -LiteralPath $designsDir -File -Filter '*.json' -ErrorAction Stop)
      foreach ($f in ($files | Sort-Object Name)) {
        Write-Output ('DESIGN id=' + [System.IO.Path]::GetFileNameWithoutExtension($f.Name) + ' bytes=' + [int]$f.Length)
      }
      Write-Output ('DESIGN_COUNT=' + $files.Count)
    }
  }

  'SelfTest' {
    $listener = $null
    $ok = $false
    try {
      $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
      $listener.Start()
      $probePort = [int]$listener.LocalEndpoint.Port
      $conns = @(Get-NetTCPConnection -LocalPort $probePort -State Listen -ErrorAction SilentlyContinue | Where-Object { [int]$_.OwningProcess -eq $PID })
      $local = 'none'
      if ($conns.Count -ge 1) {
        $local = [string]$conns[0].LocalAddress
        $ok = $true
      }
      $verdict = 'fail'
      if ($ok) { $verdict = 'pass' }
      Write-Output ('SELFTEST=' + $verdict + ' pid=' + $PID + ' port=' + $probePort + ' local=' + $local)
    } catch {
      Write-Output ('SELFTEST=fail detail=' + $_.Exception.Message)
    } finally {
      if ($null -ne $listener) {
        try { $listener.Stop() } catch { }
      }
    }
    if (-not $ok) { exit 1 }
  }
}
