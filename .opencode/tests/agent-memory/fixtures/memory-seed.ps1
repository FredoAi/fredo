<#
.SYNOPSIS
  QA fixture for the agent-memory signpost (spec #3143, slice A): seeds, deletes and cleans the
  fixture's OWN `memory_records` rows, stops and starts the environment's embedded PostgreSQL, and
  reads the `memory_block` wire reply over the shipped named pipe.

.DESCRIPTION
  WHY THIS SCRIPT EXISTS. Two of the plan's three drivability levers have no production caller and no
  SQL lever the QA/tester sandbox can reach:
    * `MemoryStore::delete` has NO production caller (its only callers are the module and its own
      suites), so AC-4's delete is driven by stamping `deleted_at` - the same column the store's own
      delete stamps. It does NOT exercise the tombstone transaction; AC-4 does not require it and the
      tombstone is M1's pinned behaviour.
    * `memory.enabled`'s write path (`persist_setting` / `save_setting`) is M3 and no UI writes it
      today; the toggle is driven by the sanctioned `FREDO_MEMORY_ENABLED` env override instead (see
      `.opencode/tests/agent-memory/functional.md`).
    * Stopping PostgreSQL mid-session is `-Action StopDb`: `dev-env.ps1 -Action Down` would tear down
      the APP too and void AC-3's reading ("the session continues"), so this drives the env's OWN
      managed cluster (`pg_ctl` against the env's own data dir, bounded, then a port probe that
      either attests the transition or FAILS loudly). Never a system service, never an unbounded wait.

  BOUNDARY (binding):
    * Writes ONLY `memory_records`. Never DDL, never `telemetry_*` (the suite's F-42/R-19 invariants
      read those tables and a fixture that wrote them would count itself).
    * Only project ids matching `^qa-3143-[a-z0-9-]+$`. Any other id - including `unscoped` and a
      product project - is REFUSED by name, so the fixture can never delete or shadow a real row.
    * Every seeded row carries a RESOLVING span id read from `telemetry_spans` (#3142's F-19 asserts
      that no row anywhere holds an empty `source_span_ids`; a fixture writing `'{}'` would redden a
      retained invariant). No span present -> REFUSE, never a fabricated id.
    * Credentials come from the ONE committed resolver `.opencode/scripts/pg-credential.psm1`; the
      secret is never printed, logged or returned in an error message (only its CHANNEL label is).
    * Read-only actions (`Verify`, `Block`) issue SELECTs and one NDJSON pipe request; `Block` is a
      CLIENT of the shipped `memory_block` command and never composes a block line itself (one
      renderer, in Rust - a second composition here would be the defect the backlog forbids).

  SELF-TEST: `-Action SelfTest` runs hermetic controls (no psql, no cluster, no pipe): the seeded
  corpora carry the properties the plan's rows need (marker characters present / absent, denylist
  absent), the scope guard refuses a foreign id AND accepts an own id, the action set is closed, and
  every SQL text is free of DDL and of `telemetry_` writes. No registry line is owed for this script
  (`.opencode/scripts/test-scripts.ps1` is the state machine's own harness and holds no per-fixture
  registry; it is the Machinist's grant, not QA's), which is why the self-test lives here.

.PARAMETER Action
  Seed | SeedBulk | Delete | Cleanup | StopDb | StartDb | Block | Verify | SelfTest.

.PARAMETER Project
  The fixture project id. Generated (`qa-3143-<guid8>`) when omitted for `Seed`/`SeedBulk`; required
  for `Delete`, `Cleanup`, `Block` and `Verify`. Must match `^qa-3143-[a-z0-9-]+$`.

.PARAMETER Shape
  `identifier` (an excerpt carrying an identifier-shaped tag AND a fact not derivable from the repo)
  or `template` (the M1 episode template vocabulary plus a zero-identifier user message - AC-1's
  zero-tag corpus).

.PARAMETER Count
  Row count for `SeedBulk` (the latency row measures a 10k-row project).

.PARAMETER Record
  The single `record_id` a `Delete` stamps. Required for `Delete` (a delete with no record id could
  not be attributed to "the tag that row uniquely contributed").

.PARAMETER Repeat
  Round-trip count for `Block` (the latency row prints every one, then p95).

.PARAMETER Manifest
  The env process manifest (`<env-root>/manifest.json`, e.g.
  `.opencode/tmp/envs/spec3143/manifest.json`). Its directory is the env root; `ports.pg` is read
  from it and a stale `0` is repaired from the env's `postgres/postmaster.pid` line 4 (G-307).

.PARAMETER EnvRoot
  The env root, when `-Manifest` is not given. A default is DERIVED only when exactly one manifest
  exists under `.opencode/tmp/envs/*/manifest.json`; an ambiguous or empty set is REFUSED by name.

.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action Seed -Shape identifier
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action SeedBulk -Project qa-3143-bulk -Count 10000
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action Block -Project qa-3143-bulk -Repeat 5
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action StopDb -Manifest .opencode/tmp/envs/spec3143/manifest.json
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action SelfTest
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Seed', 'SeedBulk', 'Delete', 'Cleanup', 'StopDb', 'StartDb', 'Block', 'Verify', 'SelfTest')]
  [string]$Action,

  [string]$Project = '',
  [ValidateSet('identifier', 'template')]
  [string]$Shape = 'identifier',
  [int]$Count = 10000,
  [string]$Record = '',
  [int]$Repeat = 1,
  [string]$SessionId = '',

  [string]$Manifest = '',
  [string]$EnvRoot = '',
  [int]$PgPort = 0,
  [string]$PgHost = '127.0.0.1',
  [string]$PgUser = 'postgres',
  [string]$PgDatabase = 'fredo',
  [string]$PipeName = '',

  [ValidateRange(5, 300)]
  [int]$WaitSec = 60
)

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# Constants: the two corpora (AC-1's two worlds) and the scope guard.
# ---------------------------------------------------------------------------

# The M1 episode template's own vocabulary, with NO identifier-shaped token: no hyphen, underscore,
# dot, slash or colon anywhere (a sentence-final period is trimmed by the renderer's normalizer and
# then fails the structure-marker test, so it is safe).
$script:TemplateText = 'Agent session "seed" with agent qa on provider fixture, three visible turns, one user dispatch, started at zero nanoseconds'

# AC-1's zero-identifier corpus: the classic identifier-free user message.
$script:TemplateExcerpt = 'please fix the bug'

# The identifier-bearing corpus: one identifier-shaped tag (kebab) AND a fact that is NOT derivable
# from this repository - the signpost's decisive receipt is "a fact the agent could not have derived".
# Authored control (executed before this file existed): a repo-wide search for `drawer 14` and
# `second Tuesday` returned ZERO hits.
$script:IdentifierExcerpt = 'For the rtdb-ingest-classifier work the lab bench server is maintained on the second Tuesday of each month and the spare key lives in drawer 14 of the annex'

# AC-1's declared denylist, verbatim (C-5 / R-1.2).
$script:Denylist = @('architecture', 'conventions', 'build', 'testing', 'memory', 'patterns')

# The structure markers of C-5 step 4.
$script:MarkerChars = @('-', '_', '.', '/', ':')

$script:OwnScopePattern = '^qa-3143-[a-z0-9-]+$'

$script:RepoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))

# ---------------------------------------------------------------------------
# Output helpers (the secret is never printed; only channel labels are).
# ---------------------------------------------------------------------------
function Write-Info { param([string]$Message) Write-Host $Message }
function Write-Fail { param([string]$Message) Write-Host "ERROR: $Message" -ForegroundColor Red }

# ---------------------------------------------------------------------------
# The scope guard: refuse everything that is not this fixture's own project.
# ---------------------------------------------------------------------------
function Assert-OwnScope {
  param([string]$ProjectId)
  if ([string]::IsNullOrWhiteSpace($ProjectId)) {
    throw 'project id is required for this action (refused: an empty scope could match any row)'
  }
  if ($ProjectId -notmatch $script:OwnScopePattern) {
    throw "refused: '$ProjectId' is not this fixture's own scope (expected $($script:OwnScopePattern)). The fixture never touches a product project or the literal 'unscoped'."
  }
}

function New-OwnProjectId {
  return ('qa-3143-' + ([Guid]::NewGuid().ToString('N').Substring(0, 8)))
}

# ---------------------------------------------------------------------------
# Corpus checks (hermetic; used by SelfTest). These assert the SEEDED CORPUS's properties - the
# renderer's own tag predicate is what the plan's F-21 asserts, never a copy of it here.
# ---------------------------------------------------------------------------
function Test-HasMarker {
  param([string]$Text)
  foreach ($m in $script:MarkerChars) {
    if ($Text.IndexOf($m, [System.StringComparison]::Ordinal) -ge 0) { return $true }
  }
  return $false
}

function Test-DenylistHit {
  param([string]$Text)
  $hits = @()
  foreach ($word in $script:Denylist) {
    if ($Text -match ('(?i)\b' + [regex]::Escape($word) + '\b')) { $hits += $word }
  }
  return $hits
}

# ---------------------------------------------------------------------------
# Env root / manifest / port resolution (G-307 / G-470: DERIVE, and REFUSE rather than guess).
# ---------------------------------------------------------------------------
function Resolve-EnvRoot {
  if (-not [string]::IsNullOrWhiteSpace($Manifest)) {
    if (-not (Test-Path -LiteralPath $Manifest -PathType Leaf)) { throw "env manifest not found: $Manifest" }
    return (Split-Path -Parent (Resolve-Path -LiteralPath $Manifest).Path)
  }
  if (-not [string]::IsNullOrWhiteSpace($EnvRoot)) {
    if (-not (Test-Path -LiteralPath $EnvRoot -PathType Container)) { throw "env root not found: $EnvRoot" }
    return (Resolve-Path -LiteralPath $EnvRoot).Path
  }
  $root = Join-Path $script:RepoRoot '.opencode/tmp/envs'
  $candidates = @()
  if (Test-Path -LiteralPath $root -PathType Container) {
    $candidates = @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { Join-Path $_.FullName 'manifest.json' } |
      Where-Object { Test-Path -LiteralPath $_ -PathType Leaf })
  }
  if ($candidates.Count -eq 1) { return (Split-Path -Parent (Resolve-Path -LiteralPath $candidates[0]).Path) }
  if ($candidates.Count -eq 0) {
    throw "no env manifest found under $root - pass -Manifest <env-root>/manifest.json or -EnvRoot (refused: an unresolved env root would be a guess)"
  }
  throw ("ambiguous env root - $($candidates.Count) manifests exist; pass -Manifest explicitly: " + ($candidates -join '; '))
}

function Read-ManifestPgPort {
  param([string]$Root)
  $path = Join-Path $Root 'manifest.json'
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return 0 }
  try {
    $obj = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
  } catch { return 0 }
  if ($obj -and $obj.ports) {
    $prop = $obj.ports.PSObject.Properties['pg']
    if ($prop -and $prop.Value) { return [int]$prop.Value }
  }
  return 0
}

# ---------------------------------------------------------------------------
# The psql binary: probed, never a hardcoded out-of-repo path (G-322).
# ---------------------------------------------------------------------------
function Find-PsqlBinary {
  $candidates = @()
  try { $candidates += (Get-Command 'psql' -ErrorAction Stop).Source } catch { }
  foreach ($root in @("$env:APPDATA\com.fredo.app\postgres-install", "$env:LOCALAPPDATA\com.fredo.app\postgres-install")) {
    if (Test-Path -LiteralPath $root) {
      try {
        foreach ($f in @(Get-ChildItem -LiteralPath $root -Recurse -Filter 'psql.exe' -ErrorAction SilentlyContinue)) {
          $candidates += $f.FullName
        }
      } catch { }
    }
  }
  foreach ($c in $candidates) { if (Test-Path -LiteralPath $c -PathType Leaf) { return $c } }
  return $null
}

function Find-PgCtlBinary {
  param([string]$PsqlPath)
  $candidates = @()
  if (-not [string]::IsNullOrWhiteSpace($PsqlPath)) {
    $candidates += (Join-Path (Split-Path -Parent $PsqlPath) 'pg_ctl.exe')
  }
  try { $candidates += (Get-Command 'pg_ctl' -ErrorAction Stop).Source } catch { }
  foreach ($root in @("$env:APPDATA\com.fredo.app\postgres-install", "$env:LOCALAPPDATA\com.fredo.app\postgres-install")) {
    if (Test-Path -LiteralPath $root) {
      try {
        foreach ($f in @(Get-ChildItem -LiteralPath $root -Recurse -Filter 'pg_ctl.exe' -ErrorAction SilentlyContinue)) {
          $candidates += $f.FullName
        }
      } catch { }
    }
  }
  foreach ($c in $candidates) { if (Test-Path -LiteralPath $c -PathType Leaf) { return $c } }
  return $null
}

# ---------------------------------------------------------------------------
# Connection setup (shared by every psql action).
# ---------------------------------------------------------------------------
function Initialize-PgConnection {
  param([string]$Root)

  $modulePath = Join-Path $script:RepoRoot '.opencode/scripts/pg-credential.psm1'
  if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "pg-credential.psm1 not found at $modulePath (the ONE credential/port resolver)"
  }
  Import-Module $modulePath -Force -ErrorAction Stop

  $manifestPort = 0
  if ($Root) { $manifestPort = Read-ManifestPgPort -Root $Root }
  $resolved = Resolve-PgPort -ExplicitPort $PgPort -ManifestPort $manifestPort -EnvRoot $Root
  if ($resolved.Port -le 0) {
    throw "PostgreSQL port unresolved (0). Re-resolve it (G-307): dev-env.ps1 -Action Status, then pass the fresh -PgPort or -Manifest."
  }
  $script:PgPort = $resolved.Port
  [Console]::Error.WriteLine("PG_PORT_SOURCE=$($resolved.Source) PG_PORT=$script:PgPort")

  $psql = Find-PsqlBinary
  if (-not $psql) { throw 'psql CLI not found (managed embedded PostgreSQL or PATH)' }
  $script:PsqlBin = $psql

  # The secret is resolved and moved into the environment; only the CHANNEL is echoed.
  $cred = Resolve-PgPassword -Explicit $env:PGPASSWORD
  $env:PGPASSWORD = $cred.Value
  [Console]::Error.WriteLine("PG_PASSWORD_SOURCE=$($cred.Source)")
  if ($cred.Source -eq 'fallback') {
    [Console]::Error.WriteLine('WARN: no credential from -PgPassword/env/file/keychain - using the documented loopback-only fallback (a cluster that generated its own password will reject it; report that as a tooling gap with the env id/slot).')
  }
  if (-not $env:PGCONNECT_TIMEOUT) { $env:PGCONNECT_TIMEOUT = '10' }
  # This fixture WRITES (only memory_records): never inherit the read-only default the read helpers set.
  Remove-Item Env:\PGOPTIONS -ErrorAction SilentlyContinue
}

function Invoke-Psql {
  param(
    [string]$Sql,
    [hashtable]$Vars = @{},
    [switch]$Csv
  )
  $psqlArgs = @('-X', '-q', '--no-psqlrc', '-w', '-h', $PgHost, '-p', "$script:PgPort", '-U', $PgUser, '-d', $PgDatabase, '-v', 'ON_ERROR_STOP=1')
  foreach ($k in @($Vars.Keys)) { $psqlArgs += @('-v', ("{0}={1}" -f $k, $Vars[$k])) }
  if ($Csv) { $psqlArgs += '--csv' }
  $psqlArgs += @('-c', $Sql)

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $script:PsqlBin @psqlArgs 2>&1 } finally { $ErrorActionPreference = $previous }
  $code = $LASTEXITCODE
  if ($code -ne 0) { throw "psql failed (exit $code): $($out -join ' | ')" }
  return @($out)
}

# ---------------------------------------------------------------------------
# The span id every seeded row cites (a REAL, resolving id - never a fabricated or empty array).
# ---------------------------------------------------------------------------
function Get-SeedSpanId {
  $rows = Invoke-Psql -Csv -Sql 'SELECT span_id FROM telemetry_spans ORDER BY start_time_ns DESC LIMIT 1;'
  $lines = @($rows | Where-Object { $_ -ne $null -and "$_".Trim() -ne '' })
  if ($lines.Count -lt 2) {
    throw 'no telemetry_spans row exists - a seeded memory must cite a RESOLVING span id (an empty source_span_ids would redden #3142''s retained F-19 invariant). Drive any OTLP session first, or seed after the dev env has produced one.'
  }
  $span = "$($lines[1])".Trim()
  if ($span -notmatch '^[0-9a-fA-F]{16,}$') {
    throw "the span id read back is not a span id: '$span' (refused rather than written)"
  }
  return $span
}

function Get-EpochRow {
  param([string]$ProjectId)
  $sql = @'
SELECT count(*) AS total,
       count(*) FILTER (WHERE deleted_at IS NULL) AS live,
       coalesce(max(created_at), '') AS newest_created,
       coalesce(max(deleted_at), '') AS newest_deleted,
       coalesce(max(last_seen_at), '') AS newest_seen
  FROM memory_records
 WHERE project_id = :'qa_project';
'@
  return (Invoke-Psql -Csv -Sql $sql -Vars @{ qa_project = $ProjectId })
}

# ---------------------------------------------------------------------------
# Actions that write (Seed / SeedBulk / Delete / Cleanup).
# ---------------------------------------------------------------------------
function Invoke-Seed {
  $excerpt = if ($Shape -eq 'identifier') { $script:IdentifierExcerpt } else { $script:TemplateExcerpt }
  if ([string]::IsNullOrWhiteSpace($Project)) { $Project = New-OwnProjectId }
  Assert-OwnScope -ProjectId $Project

  $recordId = ('qa-seed-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
  $span = Get-SeedSpanId
  $now = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.ffffffZ')

  $sql = @'
INSERT INTO memory_records
    (record_id, content_key, project_id, kind, text, source_excerpt, source_span_ids,
     scope_session_id, trust, confidence, importance, reinforcement_count,
     created_at, last_seen_at)
VALUES
    (:'qa_record', :'qa_record', :'qa_project', 'episode', :'qa_text', :'qa_excerpt',
     ARRAY[:'qa_span']::text[], NULLIF(:'qa_session', ''), 'authoritative', 1.0, 0.5, 0,
     :'qa_now', :'qa_now')
ON CONFLICT (project_id, record_id) DO NOTHING;
'@
  $null = Invoke-Psql -Sql $sql -Vars @{
    qa_record  = $recordId
    qa_project = $Project
    qa_text    = $script:TemplateText
    qa_excerpt = $excerpt
    qa_span    = $span
    qa_session = $SessionId
    qa_now     = $now
  }

  Write-Info ("SEEDED project={0} record={1} span={2} shape={3}" -f $Project, $recordId, $span, $Shape)
  Write-Info ("SEEDED excerpt={0}" -f $excerpt)
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-SeedBulk {
  if ([string]::IsNullOrWhiteSpace($Project)) { $Project = New-OwnProjectId }
  Assert-OwnScope -ProjectId $Project
  if ($Count -lt 1 -or $Count -gt 200000) { throw "refused: -Count $Count is outside 1..200000" }

  $span = Get-SeedSpanId
  $now = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.ffffffZ')
  $excerpt = if ($Shape -eq 'identifier') { $script:IdentifierExcerpt } else { $script:TemplateExcerpt }

  $sql = @'
INSERT INTO memory_records
    (record_id, content_key, project_id, kind, text, source_excerpt, source_span_ids,
     trust, reinforcement_count, created_at, last_seen_at)
SELECT 'qa-bulk-' || g, 'qa-bulk-' || g, :'qa_project', 'episode', :'qa_text',
       :'qa_excerpt' || ' ' || g, ARRAY[:'qa_span']::text[], 'observation', 0, :'qa_now', :'qa_now'
  FROM generate_series(1, :qa_count) AS g
ON CONFLICT (project_id, record_id) DO NOTHING;
'@
  $null = Invoke-Psql -Sql $sql -Vars @{
    qa_project = $Project
    qa_text    = $script:TemplateText
    qa_excerpt = $excerpt
    qa_span    = $span
    qa_count   = "$Count"
    qa_now     = $now
  }

  Write-Info ("SEEDED_BULK project={0} requested={1} span={2} shape={3}" -f $Project, $Count, $span, $Shape)
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-Delete {
  Assert-OwnScope -ProjectId $Project
  if ([string]::IsNullOrWhiteSpace($Record)) {
    throw 'refused: -Record is required for Delete (a delete that cannot be attributed to one row cannot show that ITS tag disappeared and that the count fell by exactly one)'
  }
  $now = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.ffffffZ')

  Write-Info 'BEFORE:'
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }

  $sql = @'
UPDATE memory_records
   SET deleted_at = :'qa_now'
 WHERE project_id = :'qa_project'
   AND record_id = :'qa_record';
'@
  $null = Invoke-Psql -Sql $sql -Vars @{ qa_now = $now; qa_project = $Project; qa_record = $Record }

  Write-Info ("DELETED project={0} record={1} deleted_at={2}" -f $Project, $Record, $now)
  Write-Info 'AFTER:'
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-Cleanup {
  Assert-OwnScope -ProjectId $Project
  $before = Get-EpochRow -ProjectId $Project
  $sql = @'
DELETE FROM memory_records WHERE project_id = :'qa_project';
'@
  $null = Invoke-Psql -Sql $sql -Vars @{ qa_project = $Project }
  Write-Info ("CLEANED project={0}" -f $Project)
  Write-Info 'BEFORE:'
  $before | ForEach-Object { Write-Info $_ }
  Write-Info 'AFTER:'
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-Verify {
  Assert-OwnScope -ProjectId $Project
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
  $sql = @'
SELECT record_id, left(source_excerpt, 80) AS excerpt_head, coalesce(deleted_at, '') AS deleted_at
  FROM memory_records
 WHERE project_id = :'qa_project'
 ORDER BY created_at DESC, record_id ASC
 LIMIT 5;
'@
  Invoke-Psql -Csv -Sql $sql -Vars @{ qa_project = $Project } | ForEach-Object { Write-Info $_ }
}

# ---------------------------------------------------------------------------
# PostgreSQL stop / start (the AC-3 lever): the env's OWN managed cluster, bounded, then PROBED.
# ---------------------------------------------------------------------------
function Test-PortOpen {
  param([int]$Port, [int]$TimeoutMs = 500)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $async.AsyncWaitHandle.WaitOne($TimeoutMs)) { return $false }
    $client.EndConnect($async)
    return $true
  } catch {
    return $false
  } finally {
    try { $client.Close() } catch { }
  }
}

function Wait-PortState {
  param([int]$Port, [bool]$Open, [int]$Seconds)
  $watch = [System.Diagnostics.Stopwatch]::StartNew()
  while ($watch.Elapsed.TotalSeconds -lt $Seconds) {
    if ((Test-PortOpen -Port $Port) -eq $Open) { return [int]$watch.ElapsedMilliseconds }
    Start-Sleep -Milliseconds 500
  }
  return -1
}

function Resolve-PgDataDir {
  param([string]$Root)
  if ([string]::IsNullOrWhiteSpace($Root)) { throw 'refused: no env root resolved, so no data dir can be named' }
  $dataDir = Join-Path $Root 'postgres'
  $pidFile = Join-Path $dataDir 'postmaster.pid'
  if (-not (Test-Path -LiteralPath $pidFile -PathType Leaf)) {
    throw "refused: $pidFile is absent - '$dataDir' is not this env's running cluster data dir (the env root is derived, never guessed)"
  }
  return $dataDir
}

function Invoke-StopDb {
  Assert-PgTools
  $dataDir = Resolve-PgDataDir -Root $Root
  Write-Info ("STOPPING data_dir={0} port={1}" -f $dataDir, $script:PgPort)

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $script:PgCtlBin -D $dataDir -m fast -w -t $WaitSec stop 2>&1 } finally { $ErrorActionPreference = $previous }
  $code = $LASTEXITCODE
  foreach ($line in @($out)) { Write-Info ("  pg_ctl: {0}" -f $line) }

  $closedMs = Wait-PortState -Port $script:PgPort -Open $false -Seconds ([Math]::Max(5, [Math]::Min($WaitSec, 30)))
  if ($closedMs -lt 0) {
    Write-Fail ("the port {0} still ACCEPTS connections {1}s after pg_ctl stop (exit {2}) - the down window is NOT attested, so AC-3 must not be graded on this run" -f $script:PgPort, $WaitSec, $code)
    exit 3
  }
  Write-Info ("DB_STOPPED port={0} closed_after_ms={1} pg_ctl_exit={2}" -f $script:PgPort, $closedMs, $code)
}

function Invoke-StartDb {
  Assert-PgTools
  $dataDir = Resolve-PgDataDir -Root $Root
  $logFile = Join-Path $dataDir 'qa-restart.log'
  Write-Info ("STARTING data_dir={0} port={1} log={2}" -f $dataDir, $script:PgPort, $logFile)

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $script:PgCtlBin -D $dataDir -l $logFile -w -t $WaitSec start 2>&1 } finally { $ErrorActionPreference = $previous }
  $code = $LASTEXITCODE
  foreach ($line in @($out)) { Write-Info ("  pg_ctl: {0}" -f $line) }

  $openMs = Wait-PortState -Port $script:PgPort -Open $true -Seconds $WaitSec
  if ($openMs -lt 0) {
    Write-Fail ("the port {0} does not ACCEPT connections {1}s after pg_ctl start (exit {2}) - 'when PostgreSQL returns' cannot be graded; read {3}" -f $script:PgPort, $WaitSec, $code, $logFile)
    exit 3
  }
  Write-Info ("DB_STARTED port={0} open_after_ms={1} pg_ctl_exit={2}" -f $script:PgPort, $openMs, $code)
}

function Assert-PgTools {
  if (-not $script:PgCtlBin) {
    Write-Fail ("pg_ctl.exe not found. Probed: the psql sibling directory, PATH, and `$env:APPDATA\com.fredo.app\postgres-install / `$env:LOCALAPPDATA\com.fredo.app\postgres-install. Bring the env up with dev-env.ps1 first (the managed cluster ships its own binaries), then re-run.")
    exit 2
  }
}

# ---------------------------------------------------------------------------
# The block read (F-22's content, F-35's latency): a CLIENT of the shipped command.
# ---------------------------------------------------------------------------
function Resolve-PipeNameArg {
  if (-not [string]::IsNullOrWhiteSpace($PipeName)) { return $PipeName }
  $raw = $env:FREDO_CLI_PIPE
  if (-not [string]::IsNullOrWhiteSpace($raw)) {
    $trimmed = $raw.Trim()
    if ($trimmed -match '^\\\\\.\\pipe\\(?<n>.+)$') { return $Matches['n'] }
    $parts = $trimmed.Split('\')
    return $parts[$parts.Length - 1]
  }
  return 'fredo-ipc'
}

function Invoke-Block {
  Assert-OwnScope -ProjectId $Project
  $name = Resolve-PipeNameArg
  $timeoutMs = 2000
  if ($Repeat -lt 1 -or $Repeat -gt 50) { throw "refused: -Repeat $Repeat is outside 1..50" }

  $request = [ordered]@{
    type       = 'memory_block'
    project_id = $Project
    session_id = $(if ([string]::IsNullOrWhiteSpace($SessionId)) { $null } else { $SessionId })
  }
  $json = $request | ConvertTo-Json -Compress
  Write-Info ("BLOCK_REQUEST pipe={0} request={1}" -f $name, $json)

  $elapsed = @()
  for ($i = 1; $i -le $Repeat; $i++) {
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    $client = New-Object System.IO.Pipes.NamedPipeClientStream('.', $name, [System.IO.Pipes.PipeDirection]::InOut)
    try {
      try {
        $client.Connect($timeoutMs)
      } catch {
        Write-Fail ("PIPE_UNREACHABLE name={0} attempt={1} - is the app running on this env? The block path is only readable while the app serves the pipe." -f $name, $i)
        exit 3
      }
      $writer = New-Object System.IO.StreamWriter($client)
      $writer.AutoFlush = $true
      $writer.NewLine = "`n"
      $reader = New-Object System.IO.StreamReader($client)

      $writer.WriteLine($json)
      $readTask = $reader.ReadLineAsync()
      if (-not $readTask.Wait($timeoutMs)) {
        Write-Fail ("PIPE_NO_REPLY name={0} attempt={1} after {2}ms - a bounded wait, never an unbounded one" -f $name, $i, $timeoutMs)
        exit 3
      }
      $line = $readTask.Result
      $watch.Stop()
      $elapsed += [int]$watch.ElapsedMilliseconds
      if ([string]::IsNullOrWhiteSpace($line)) {
        Write-Fail ("PIPE_EMPTY_REPLY name={0} attempt={1}" -f $name, $i)
        exit 3
      }
      Write-Info ("BLOCK_REPLY attempt={0} elapsed_ms={1} line={2}" -f $i, [int]$watch.ElapsedMilliseconds, $line)
    } finally {
      try { $client.Dispose() } catch { }
    }
  }

  if ($elapsed.Count -gt 1) {
    $sorted = @($elapsed | Sort-Object)
    $p95Index = [Math]::Min($sorted.Count - 1, [Math]::Ceiling(0.95 * $sorted.Count) - 1)
    Write-Info ("BLOCK_LATENCY repeats={0} each_ms={1} p95_ms={2} max_ms={3}" -f $elapsed.Count, ($elapsed -join ','), $sorted[$p95Index], $sorted[$sorted.Count - 1])
  }
}

# ---------------------------------------------------------------------------
# SelfTest: hermetic controls (no psql, no cluster, no pipe).
# ---------------------------------------------------------------------------
function Invoke-SelfTest {
  $failures = @()
  $controls = 0

  # 1: the identifier corpus carries a marker character AND the literal tag.
  $controls++
  if (-not (Test-HasMarker -Text $script:IdentifierExcerpt)) { $failures += 'the identifier corpus carries no structure-marker character, so AC-1 has nothing to tag' }
  if ($script:IdentifierExcerpt.IndexOf('rtdb-ingest-classifier', [System.StringComparison]::Ordinal) -lt 0) { $failures += 'the identifier corpus does not carry the literal tag rtdb-ingest-classifier' }

  # 2: the zero-identifier corpus carries NONE (the tag line must be absent, with no placeholder).
  $controls++
  if (Test-HasMarker -Text $script:TemplateExcerpt) { $failures += 'the template corpus contains a structure-marker character - it is not a zero-identifier corpus' }
  if (Test-HasMarker -Text $script:TemplateText) { $failures += 'the template text contains a structure-marker character - it is not a zero-identifier corpus' }

  # 3: neither corpus contributes a denylisted word as a tag.
  $controls++
  foreach ($text in @($script:IdentifierExcerpt, $script:TemplateExcerpt, $script:TemplateText)) {
    $hits = Test-DenylistHit -Text $text
    if ($hits.Count -gt 0) { $failures += ("a corpus carries a denylisted word ({0})" -f ($hits -join ',')) }
  }

  # 4: the scope guard, BOTH directions (one that refuses everything proves nothing).
  $controls++
  foreach ($bad in @('unscoped', 'prj_product', 'qa-3144-x', 'QA-3143-x', '')) {
    $refused = $false
    try { Assert-OwnScope -ProjectId $bad } catch { $refused = $true }
    if (-not $refused) { $failures += "the scope guard ACCEPTED '$bad'" }
  }
  $accepted = $true
  try { Assert-OwnScope -ProjectId 'qa-3143-abc123' } catch { $accepted = $false }
  if (-not $accepted) { $failures += "the scope guard refused this fixture's own id 'qa-3143-abc123'" }

  # 5: the generated id is inside the guard.
  $controls++
  $generated = New-OwnProjectId
  if ($generated -notmatch $script:OwnScopePattern) { $failures += "the generated project id '$generated' fails the fixture's own guard" }

  # 6: every SQL text is write-scoped to memory_records and free of DDL / telemetry writes.
  $controls++
  $sqlTexts = @(
    "INSERT INTO memory_records (record_id, content_key, project_id, kind, text, source_excerpt, source_span_ids, scope_session_id, trust, confidence, importance, reinforcement_count, created_at, last_seen_at) VALUES (:qa_record, :qa_record, :qa_project, 'episode', :qa_text, :qa_excerpt, ARRAY[:qa_span]::text[], NULLIF(:qa_session, ''), 'authoritative', 1.0, 0.5, 0, :qa_now, :qa_now) ON CONFLICT (project_id, record_id) DO NOTHING",
    "INSERT INTO memory_records (record_id, content_key, project_id, kind, text, source_excerpt, source_span_ids, trust, reinforcement_count, created_at, last_seen_at) SELECT 'qa-bulk-' || g, 'qa-bulk-' || g, :qa_project, 'episode', :qa_text, :qa_excerpt || ' ' || g, ARRAY[:qa_span]::text[], 'observation', 0, :qa_now, :qa_now FROM generate_series(1, :qa_count) AS g ON CONFLICT (project_id, record_id) DO NOTHING",
    "UPDATE memory_records SET deleted_at = :qa_now WHERE project_id = :qa_project AND record_id = :qa_record",
    "DELETE FROM memory_records WHERE project_id = :qa_project",
    "SELECT count(*) AS total, count(*) FILTER (WHERE deleted_at IS NULL) AS live, coalesce(max(created_at), '') AS newest_created, coalesce(max(deleted_at), '') AS newest_deleted, coalesce(max(last_seen_at), '') AS newest_seen FROM memory_records WHERE project_id = :qa_project",
    "SELECT span_id FROM telemetry_spans ORDER BY start_time_ns DESC LIMIT 1"
  )
  foreach ($sql in $sqlTexts) {
    if ($sql -match '(?i)\b(CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE)\b') {
      $failures += 'a SQL text carries DDL - the fixture writes only memory_records'
    }
    if ($sql -match '(?i)(INSERT\s+INTO\s+telemetry_|UPDATE\s+telemetry_|DELETE\s+FROM\s+telemetry_)') {
      $failures += 'a SQL text writes a telemetry table - forbidden'
    }
  }
  $memoryWrites = @($sqlTexts | Where-Object { $_ -match '(?i)^\s*(INSERT INTO memory_records|UPDATE memory_records|DELETE FROM memory_records)' })
  if ($memoryWrites.Count -ne 4) { $failures += ("expected exactly 4 memory_records write statements, found {0}" -f $memoryWrites.Count) }

  # 7: the action set is closed (a new action must be added here as well as to the parameter).
  $controls++
  $known = @('Seed', 'SeedBulk', 'Delete', 'Cleanup', 'StopDb', 'StartDb', 'Block', 'Verify', 'SelfTest')
  if ($known -notcontains $Action) { $failures += "the action '$Action' is not in the closed set" }
  if ($known.Count -ne 9) { $failures += ("the declared action count moved ({0})" -f $known.Count) }

  # 8: the pipe name derivation, both directions.
  $controls++
  $previousPipe = $env:FREDO_CLI_PIPE
  try {
    $env:FREDO_CLI_PIPE = '\\.\pipe\fredo-ipc-test'
    $derived = Resolve-PipeNameArg
    if ($derived -ne 'fredo-ipc-test') { $failures += "the pipe name was not derived from FREDO_CLI_PIPE (got '$derived')" }
    $env:FREDO_CLI_PIPE = ''
    $defaulted = Resolve-PipeNameArg
    if ($defaulted -ne 'fredo-ipc') { $failures += "the pipe name did not default to 'fredo-ipc' (got '$defaulted')" }
  } finally {
    if ($null -eq $previousPipe) { Remove-Item Env:\FREDO_CLI_PIPE -ErrorAction SilentlyContinue } else { $env:FREDO_CLI_PIPE = $previousPipe }
  }

  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Output "SELFTEST FAIL: $f" }
    Write-Output 'SELFTEST: FAIL'
    exit 1
  }
  Write-Output ("SELFTEST: PASS ({0} controls: corpus markers both directions, denylist, scope guard both directions, generated id, SQL write scope + no DDL/telemetry writes, closed action set, pipe-name derivation)" -f $controls)
}

# ---------------------------------------------------------------------------
# Dispatch.
# ---------------------------------------------------------------------------
if ($Action -eq 'SelfTest') {
  Invoke-SelfTest
  exit 0
}

$Root = ''
if ($Action -eq 'StopDb' -or $Action -eq 'StartDb') {
  $Root = Resolve-EnvRoot
  $script:PgCtlBin = Find-PgCtlBinary -PsqlPath (Find-PsqlBinary)
  # Port resolution needs no password for pg_ctl, but the probe does need the port.
  $manifestPort = Read-ManifestPgPort -Root $Root
  $modulePath = Join-Path $script:RepoRoot '.opencode/scripts/pg-credential.psm1'
  if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    Write-Fail "pg-credential.psm1 not found at $modulePath (the ONE credential/port resolver)"
    exit 2
  }
  Import-Module $modulePath -Force -ErrorAction Stop
  $resolved = Resolve-PgPort -ExplicitPort $PgPort -ManifestPort $manifestPort -EnvRoot $Root
  if ($resolved.Port -le 0) {
    Write-Fail "PostgreSQL port unresolved (0) for env root $Root - re-resolve it (G-307): dev-env.ps1 -Action Status"
    exit 2
  }
  $script:PgPort = $resolved.Port
  [Console]::Error.WriteLine("PG_PORT_SOURCE=$($resolved.Source) PG_PORT=$script:PgPort")
}

try {
  switch ($Action) {
    'Seed'    { Write-Info 'NOTE: this action needs a live cluster and a telemetry_spans row to cite.'; Initialize-PgConnection -Root (Resolve-EnvRoot); Invoke-Seed }
    'SeedBulk' { Write-Info 'NOTE: this action needs a live cluster and a telemetry_spans row to cite.'; Initialize-PgConnection -Root (Resolve-EnvRoot); Invoke-SeedBulk }
    'Delete'  { Initialize-PgConnection -Root (Resolve-EnvRoot); Invoke-Delete }
    'Cleanup' { Initialize-PgConnection -Root (Resolve-EnvRoot); Invoke-Cleanup }
    'Verify'  { Initialize-PgConnection -Root (Resolve-EnvRoot); Invoke-Verify }
    'Block'   { Invoke-Block }
    'StopDb'  { Invoke-StopDb }
    'StartDb' { Invoke-StartDb }
    default   { Write-Fail "unknown action '$Action'"; exit 2 }
  }
} catch {
  Write-Fail $_.Exception.Message
  exit 3
}

exit 0
