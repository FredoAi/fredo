#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Read-only host-side probe for the Spec #3504 local-backend fixtures: listening
  sockets owned by a qa3504 backend process, the backend process inventory, an HTTP
  request to the app's own backend, and the backend's data-dir marker.

.DESCRIPTION
  The QA Plan rows for the local-backend feature read four host facts the webview tools
  cannot see: which local address a backend listens on (loopback only), which process
  runs it (the resolved package path, no shell), what the backend answers with and
  without the per-instance bearer token, and whether the per-app data dir was created
  and written. This script is that read, committed once (G-457: a durable executable
  lever lives in the suite's own home, not in an improvised scratch script).

  It is a FAITHFUL reader and nothing more: it prints `LISTENER ...`, `PROCESS ...`,
  `HTTP=`, `BODY=`, `DATA_MARKER=` lines and a count line per action, and applies no
  interpretation. The caller scores the readings.

  The tester's sandbox cannot chain a command, so run it through the committed wrapper:
    powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/local-backend/scripts/qa3504-backend-probe.ps1 -Action Listeners -ExeLike 'qa3504-backend'"

.PARAMETER Action
  Listeners    list listening TCP sockets owned by a process whose ExecutablePath matches -ExeLike
  Processes    list every process whose ExecutablePath matches -ExeLike (pid, ppid, exe, created, cmdline)
  Http         GET http://127.0.0.1:<Port><Path> with optional Authorization: Bearer <Token>
  DataMarker   read <DataDir>/qa3504-backend-marker.txt
  SelfTest     first-green control: open an in-process loopback listener and read it back

.PARAMETER ExeLike
  Substring matched against Win32_Process.ExecutablePath. Default 'qa3504'.

.PARAMETER Port
  The backend port for -Action Http.

.PARAMETER Token
  The per-instance bearer token for -Action Http (omit for the no-token leg).

.PARAMETER Path
  The request path for -Action Http. Default '/probe'.

.PARAMETER DataDir
  The per-app backend data dir for -Action DataMarker.

.EXAMPLE
  ... -Action Listeners -ExeLike '\qa3504-backend\files\backend\server.exe'
  # -> LISTENER pid=1234 local=127.0.0.1:54321 exe=...\server.exe
  #    LISTENERS=1

.EXAMPLE
  ... -Action Processes -ExeLike 'qa3504-backend'
  # -> PROCESS pid=1234 ppid=5678 exe=...\qa3504-backend\files\backend\server.exe created=... cmdline="..."
  #    PROCESSES=1

.EXAMPLE
  ... -Action Http -Port 54321 -Token <token>
  # -> HTTP=200
  #    BODY={"marker":"QA3504-OK",...}

.EXAMPLE
  ... -Action SelfTest
  # -> SELFTEST=pass pid=... port=... local=127.0.0.1
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Listeners', 'Processes', 'Http', 'DataMarker', 'SelfTest')]
  [string]$Action,
  [string]$ExeLike = 'qa3504',
  [int]$Port = 0,
  [string]$Token = '',
  [string]$Path = '/probe',
  [string]$DataDir = ''
)

$ErrorActionPreference = 'Stop'

function Get-Qa3504Processes {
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
    $procs = @(Get-Qa3504Processes)
    foreach ($p in $procs) { Write-ProcessLine $p }
    Write-Output ('PROCESSES=' + $procs.Count)
  }

  'Listeners' {
    $procs = @(Get-Qa3504Processes)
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
      $request.Method = 'GET'
      $request.Timeout = 5000
      $request.ReadWriteTimeout = 5000
      if ($Token) { $request.Headers.Add('Authorization', 'Bearer ' + $Token) }
    } catch {
      Write-Output ('HTTP=request-error detail=' + $_.Exception.Message)
      exit 1
    }
    try {
      $response = $request.GetResponse()
      $status = [int]$response.StatusCode
      $stream = $response.GetResponseStream()
      $reader = New-Object System.IO.StreamReader($stream)
      $body = $reader.ReadToEnd()
      $reader.Dispose()
      $response.Close()
      Write-Output ('HTTP=' + $status)
      Write-Output ('BODY=' + $body)
    } catch [System.Net.WebException] {
      $webResponse = $_.Exception.Response
      if ($null -ne $webResponse) {
        $status = [int]$webResponse.StatusCode
        $body = ''
        $stream = $webResponse.GetResponseStream()
        if ($null -ne $stream) {
          $reader = New-Object System.IO.StreamReader($stream)
          $body = $reader.ReadToEnd()
          $reader.Dispose()
        }
        $webResponse.Close()
        Write-Output ('HTTP=' + $status)
        Write-Output ('BODY=' + $body)
      } else {
        Write-Output ('HTTP=connect-failed detail=' + $_.Exception.Message)
      }
    }
  }

  'DataMarker' {
    if (-not $DataDir) {
      Write-Output 'ERROR: -Action DataMarker needs -DataDir <path>'
      exit 2
    }
    $marker = Join-Path $DataDir 'qa3504-backend-marker.txt'
    if (Test-Path -LiteralPath $marker -PathType Leaf) {
      $text = (Get-Content -LiteralPath $marker -Raw)
      if ($null -ne $text) { $text = $text.Trim() } else { $text = '' }
      Write-Output ('DATA_MARKER=' + $text)
    } else {
      Write-Output 'DATA_MARKER=absent'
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
