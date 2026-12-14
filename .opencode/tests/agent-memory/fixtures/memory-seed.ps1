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
    * WRITE actions (`Seed`, `SeedBulk`, `Delete`, `Cleanup`) are confined to project ids matching
      `^qa-3143-[a-z0-9-]+$`. Any other id - including `unscoped` and a product project - is REFUSED by
      name, so the fixture can never delete or shadow a real row.
    * READ-ONLY actions (`Block`, `Verify`) accept ANY non-blank project id, because a read of a
      product project's block is exactly what F-22 needs and refusing it forced an ad-hoc client that
      nobody could re-run (G-457/G-545). `Block` is a CLIENT of the shipped `memory_block` command and
      never composes a block line itself (one renderer, in Rust).
    * Every seeded row carries a RESOLVING span id read from `telemetry_spans` (#3142's F-19 asserts
      that no row anywhere holds an empty `source_span_ids`; a fixture writing `'{}'` would redden a
      retained invariant). No span present -> REFUSE, never a fabricated id.
    * Credentials come from the ONE committed resolver `.opencode/scripts/pg-credential.psm1`; the
      secret is never printed, logged or returned in an error message (only its CHANNEL label is).

  SQL PARAMETERISATION (repaired after testing round 1). `psql -c` does NOT interpolate `:'var'` - the
  statement is sent to the server verbatim, so every parameterised action used to die with
  `syntax error at or near ":"`. The fixture now builds the final statement itself: templates carry
  `{{name}}` tokens, which `Expand-SqlTemplate` substitutes as PROPERLY QUOTED SQL LITERALS (a single
  quote in the value is doubled), and `{{=name}}` for the one integer token (`generate_series`). A
  leftover placeholder, or a `:'` reference, is REFUSED before psql is invoked, and the self-test
  grades both the escaping and the no-placeholder rule hermetically.

  DATA-DIR PREDICATES. `StopDb` requires the RUNNING marker (`postmaster.pid`), which only a started
  cluster has. `StartDb` requires the INITIALISED marker (`PG_VERSION`), which survives a stop - so
  "the cluster returns" has a lever after "the cluster went down" removed the pid file. Neither
  predicate is weakened to make the other pass.

  START PORT (repaired after testing round 1). `pg_ctl -D <data>` alone brings the cluster back on the
  data dir's DEFAULT port (5432) while the app's pool stays pinned to this env's port, so the app never
  reconnects and "the cluster returns" is unobservable. `Get-PgCtlStartArgs` is the ONE construction of
  the start invocation and carries `-o "-p <port>"`; `StartDb` then re-reads `postmaster.pid` line 4 (the
  port the SERVER recorded, through the same reader the app's own port repair uses) and refuses to report
  `DB_STARTED` unless it equals the resolved port. The port must therefore be resolvable: the pid-file
  rung is gone after a stop, so `StartDb` needs `-PgPort` (or a manifest whose `ports.pg` is non-zero) and
  refuses by name rather than defaulting.

  SELF-TEST: `-Action SelfTest` runs hermetic controls (no psql, no cluster, no pipe): the seeded
  corpora carry the properties the plan's rows need - including that the identifier lives in the
  SEARCHABLE `text` (the only column `tsv` is generated from) in the projection's own sentence
  shape, and that the bulk population's `created_at` varies so the tie-break is live; the WRITE
  scope guard refuses a foreign id and accepts an own id while the READ path accepts a product id;
  the SQL templates expand with no leftover placeholder and neutralise a quote payload; every SQL
  text is free of DDL and of `telemetry_` writes; the action set is closed; the pipe name is derived
  from the environment AND from the env manifest with `-PipeName` precedence and a printed SOURCE;
  both data-dir predicates are driven on a scratch dir in both directions; the START INVOCATION is
  asserted to carry the resolved port, with the pre-fix form (no `-o` pair) as the control that must
  NOT satisfy the predicate; and the recall request line is asserted BYTE-EXACTLY in both directions
  (explicit null session, query survived as JSON, exactly one line). No registry line is owed for
  this script (`.opencode/scripts/test-scripts.ps1` is the state machine's own harness and holds no
  per-fixture registry; it is the Machinist's grant, not QA's), which is why the self-test lives here.

.PARAMETER Action
  Seed | SeedBulk | Delete | Cleanup | StopDb | StartDb | Block | Recall | Verify | SelfTest.

.PARAMETER Query
  The `memory_recall` query text for `-Action Recall` (1..=512 chars). Required for `Recall` and
  refused outside the schema's bound — the server clamps too, but a client that sends an
  out-of-schema value is measuring its own defect.

.PARAMETER Limit
  The `memory_recall` result bound for `-Action Recall` (1..=20; the schema default is 5). Always
  carried on the wire, exactly as the tool's own schema produces it.

.PARAMETER Project
  The project id. Generated (`qa-3143-<guid8>`) when omitted for `Seed`/`SeedBulk`; required for
  `Delete`, `Cleanup`, `Block` and `Verify`. WRITE actions additionally require `^qa-3143-[a-z0-9-]+$`;
  the read-only actions accept any non-blank id.

.PARAMETER Shape
  `identifier` (an excerpt carrying an identifier-shaped tag AND a fact not derivable from the repo,
  plus a `text` composed in the projection's own sentence shape so it is SEARCHABLE) or `template`
  (the M1 episode template vocabulary plus a zero-identifier user message - AC-1's zero-tag corpus).

.PARAMETER CorpusName
  The identifier-bearing session NAME the seeded `text` carries (default `rtdb-ingest-classifier
  drawer 14`). Use it to give two projects corpora that share ONE term (F-48's sharpest edge) or a
  term only one project carries (F-49). Refused with `-Shape template`: the zero-identifier corpus
  must stay identifier-free.

.PARAMETER ReadySec
  The readiness budget for `-Action StartDb`'s OWN acceptance poll (default 120 s). `pg_ctl -w`
  reports `start` while the port may serve a minute later (round-1 testing defect 5), so `pg_ctl`'s
  exit is attested but never treated as the readiness reading.

.PARAMETER Count
  Row count for `SeedBulk` (the latency row measures a 10k-row project).

.PARAMETER Record
  The single `record_id` a `Delete` stamps. Required for `Delete` (a delete with no record id could
  not be attributed to "the tag that row uniquely contributed").

.PARAMETER Repeat
  Round-trip count for `Block` and `Recall` (the latency row prints every one, then p95; a repeat
  count above one also prints the per-attempt `recordId` sequence, which is the determinism row's
  reading).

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
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action Block -Project 4a767d7de4a1a236341da3711a0c42c5e8a72291 -Session ses_abc
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action Recall -Project qa-3143-bulk -Query "rtdb ingest classifier" -Repeat 5
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action Recall -Project 4a767d7de4a1a236341da3711a0c42c5e8a72291 -Session ses_abc -Query "drawer 14" -Limit 3
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action StopDb -Manifest .opencode/tmp/envs/spec3143/manifest.json
.EXAMPLE
  powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action SelfTest
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Seed', 'SeedBulk', 'Delete', 'Cleanup', 'StopDb', 'StartDb', 'Block', 'Recall', 'Verify', 'SelfTest')]
  [string]$Action,

  [string]$Project = '',
  [ValidateSet('identifier', 'template')]
  [string]$Shape = 'identifier',
  [int]$Count = 10000,
  [string]$Record = '',
  [int]$Repeat = 1,
  [string]$SessionId = '',
  [string]$Query = '',
  [int]$Limit = 5,

  [string]$Manifest = '',
  [string]$EnvRoot = '',
  [int]$PgPort = 0,
  [string]$PgHost = '127.0.0.1',
  [string]$PgUser = 'postgres',
  [string]$PgDatabase = 'fredo',
  [string]$PipeName = '',
  [string]$CorpusName = '',

  [ValidateRange(5, 300)]
  [int]$WaitSec = 60,
  [ValidateRange(30, 600)]
  [int]$ReadySec = 120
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

# ---------------------------------------------------------------------------
# THE SEEDED `text` - MIRRORS what the product's own projection writes.
#
# Round-1 testing defect: both writers put this file's M1 template vocabulary into `text` (the ONLY
# column `tsv` is generated from) and the identifier only into `source_excerpt`, so a seeded corpus
# could NEVER be returned by `MEMORY_SEARCH_SQL` - S-11 leg A read `Absent`, and F-59 had no tie
# population. The product is faithful to its own contract: `episode_text`
# (`memory_projection.rs:196-232`) renders
#   Agent session "<derived_name>" with agent <a> on provider <p>: N visible turn(s), M user dispatch(es), started_at_ns <ns>.
# and the identifier reaches `tsv` through the quoted session NAME. The fixture therefore composes
# the SAME sentence shape, never an invented one, and the identifier lives in `text`.
# ---------------------------------------------------------------------------
$script:IdentifierName = 'rtdb-ingest-classifier drawer 14'

# The zero-identifier corpus keeps the plain template vocabulary: `Get-EpisodeText` is used only when
# a name is supplied, so AC-1's zero-tag world stays marker-free (SelfTest control 2 asserts it).
function Get-EpisodeText {
  param([string]$Name)
  if ([string]::IsNullOrWhiteSpace($Name)) {
    throw 'refused: Get-EpisodeText needs a corpus name (a blank name would render an empty quoted session)'
  }
  if ($Name.Contains('"')) {
    throw "refused: the corpus name carries a double quote ('$Name') - the projection's sentence quotes it"
  }
  return ('Agent session "{0}" with agent qa on provider fixture: 3 visible turn(s), 1 user dispatch(es), started_at_ns 0.' -f $Name.Trim())
}

# The default identifier-bearing `text`: the projection's shape, carrying the identifier in the name.
$script:IdentifierText = Get-EpisodeText -Name $script:IdentifierName

# What a seeded row's `text` carries. `-CorpusName` supplies the identifier-bearing name (F-48's
# shared-term corpora); otherwise the Shape decides. The two worlds are never mixed: a name on the
# zero-identifier shape is refused rather than silently seeding an identifier-bearing "template".
function Get-CorpusText {
  if (-not [string]::IsNullOrWhiteSpace($CorpusName)) {
    if ($Shape -eq 'template') {
      throw "refused: -Shape template is AC-1's ZERO-identifier corpus; -CorpusName '$CorpusName' would make it identifier-bearing"
    }
    return (Get-EpisodeText -Name $CorpusName)
  }
  if ($Shape -eq 'identifier') { return $script:IdentifierText }
  return $script:TemplateText
}

# AC-1's declared denylist, verbatim (C-5 / R-1.2).
$script:Denylist = @('architecture', 'conventions', 'build', 'testing', 'memory', 'patterns')

# The structure markers of C-5 step 4.
$script:MarkerChars = @('-', '_', '.', '/', ':')

# WRITE scope: the fixture's own projects only.
$script:OwnScopePattern = '^qa-3143-[a-z0-9-]+$'

$script:RepoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))

# ---------------------------------------------------------------------------
# Output helpers (the secret is never printed; only channel labels are).
# ---------------------------------------------------------------------------
function Write-Info { param([string]$Message) Write-Host $Message }
function Write-Fail { param([string]$Message) Write-Host "ERROR: $Message" -ForegroundColor Red }

# ---------------------------------------------------------------------------
# Scope guards.
#   Assert-OwnScope   - WRITE actions only: the id must be our own `qa-3143-*` project.
#   Assert-ProjectId  - READ-ONLY actions: any non-blank id (a product project's block is a read).
# The pattern match is CASE-SENSITIVE (`-cnotmatch`): an id outside `^qa-3143-[a-z0-9-]+$` is refused,
# and `QA-3143-x` is outside it. A case-insensitive match accepted it while the self-test required it
# to be refused (round 1 defect 1).
# ---------------------------------------------------------------------------
function Assert-OwnScope {
  param([string]$ProjectId)
  if ([string]::IsNullOrWhiteSpace($ProjectId)) {
    throw 'project id is required for this action (refused: an empty scope could match any row)'
  }
  if ($ProjectId -cnotmatch $script:OwnScopePattern) {
    throw "refused: '$ProjectId' is not this fixture's own write scope (expected $($script:OwnScopePattern), case-sensitive). The fixture never writes a product project or the literal 'unscoped'; read one with -Action Block instead."
  }
}

function Assert-ProjectId {
  param([string]$ProjectId)
  if ([string]::IsNullOrWhiteSpace($ProjectId)) {
    throw 'refused: a non-blank project id is required (an empty id is not a probe, it is a typo)'
  }
}

function New-OwnProjectId {
  return ('qa-3143-' + ([Guid]::NewGuid().ToString('N').Substring(0, 8)))
}

# ---------------------------------------------------------------------------
# SQL literal quoting + template expansion.
# `psql -c` never interpolates `:'var'`; the fixture therefore renders the statement itself.
# ---------------------------------------------------------------------------
function ConvertTo-SqlLiteral {
  # NOTE: the parameter is deliberately UNTYPED so a $null argument stays $null (a `[string]` cast would
  # silently turn it into '' and render an empty literal instead of the SQL NULL keyword).
  param([AllowNull()]$Value)
  if ($null -eq $Value) { return 'NULL' }
  $text = [string]$Value
  return ("'" + $text.Replace("'", "''") + "'")
}

function Expand-SqlTemplate {
  param(
    [string]$Sql,
    [hashtable]$Vars = @{}
  )
  $result = $Sql
  foreach ($k in @($Vars.Keys)) {
    $value = [string]$Vars[$k]

    # `{{=name}}` - a validated integer, substituted RAW (the only raw token; used by generate_series).
    $rawToken = '{{=' + $k + '}}'
    if ($result.Contains($rawToken)) {
      if ($value -cnotmatch '^[0-9]{1,9}$') {
        throw "refused: the raw SQL token '$k' must be a small non-negative integer (got '$value')"
      }
      $result = $result.Replace($rawToken, $value)
    }

    # `{{name}}` - a quoted SQL literal (a single quote in the value is doubled).
    $quotedToken = '{{' + $k + '}}'
    if ($result.Contains($quotedToken)) {
      $result = $result.Replace($quotedToken, (ConvertTo-SqlLiteral -Value $value))
    }
  }
  if ($result.Contains('{{')) {
    throw "refused: the SQL template still carries an unbound placeholder after expansion: $result"
  }
  if ($result -cmatch ":'") {
    throw "refused: the SQL statement carries a psql ':' variable reference, which 'psql -c' never interpolates: $result"
  }
  return $result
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

# The env's OWN pipe name, from the same manifest the port is read from (fix-plan ST-QA-2). Round-1
# testing defect 2: the lever ignored `pipe` and silently probed the machine-global `\\.\pipe\fredo-ipc`,
# which on an isolated env reads as a product outage and is not.
function ConvertTo-PipeName {
  param([string]$Value)
  $trimmed = "$Value".Trim()
  if ($trimmed -cmatch '^\\\\\.\\pipe\\(?<n>.+)$') { return $Matches['n'] }
  $parts = $trimmed.Split('\')
  return $parts[$parts.Length - 1]
}

function Read-ManifestPipe {
  param([string]$Root)
  if ([string]::IsNullOrWhiteSpace($Root)) { return '' }
  $path = Join-Path $Root 'manifest.json'
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return '' }
  try {
    $obj = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
  } catch { return '' }
  if ($null -eq $obj) { return '' }
  $prop = $obj.PSObject.Properties['pipe']
  if (-not $prop) { return '' }
  $value = [string]$prop.Value
  if ([string]::IsNullOrWhiteSpace($value)) { return '' }
  return (ConvertTo-PipeName -Value $value)
}

function Read-ManifestEnvId {
  param([string]$Root)
  if ([string]::IsNullOrWhiteSpace($Root)) { return '' }
  $path = Join-Path $Root 'manifest.json'
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return '' }
  try {
    $obj = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
  } catch { return '' }
  if ($null -eq $obj) { return '' }
  $prop = $obj.PSObject.Properties['envId']
  if (-not $prop) { return '' }
  $value = [string]$prop.Value
  if ([string]::IsNullOrWhiteSpace($value)) { return '' }
  return $value.Trim()
}

# The env root, when one is derivable: Block/Recall must not fail merely because no manifest is
# resolvable (they may be aimed at the machine-global pipe on purpose).
function Get-EnvRootBestEffort {
  try { return (Resolve-EnvRoot) } catch { return '' }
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

  # Render the final statement HERE: `psql -c` sends its argument verbatim and never interpolates
  # `:'var'`, so the placeholders must be gone before psql sees the text.
  $statement = Expand-SqlTemplate -Sql $Sql -Vars $Vars

  $psqlArgs = @('-X', '-q', '--no-psqlrc', '-w', '-h', $PgHost, '-p', "$script:PgPort", '-U', $PgUser, '-d', $PgDatabase, '-v', 'ON_ERROR_STOP=1')
  if ($Csv) { $psqlArgs += '--csv' }
  $psqlArgs += @('-c', $statement)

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

# ---------------------------------------------------------------------------
# The SQL templates (one home each; the self-test scans exactly this list).
# ---------------------------------------------------------------------------
function Get-SqlTemplate {
  param([ValidateSet('seed', 'seedBulk', 'delete', 'cleanup', 'epoch', 'verify', 'span')][string]$Name)

  switch ($Name) {
    'seed' {
      return @'
INSERT INTO memory_records
    (record_id, content_key, project_id, kind, text, source_excerpt, source_span_ids,
     scope_session_id, trust, confidence, importance, reinforcement_count,
     created_at, last_seen_at)
VALUES
    ({{qa_record}}, {{qa_record}}, {{qa_project}}, 'episode', {{qa_text}}, {{qa_excerpt}},
     ARRAY[{{qa_span}}]::text[], NULLIF({{qa_session}}, ''), 'authoritative', 1.0, 0.5, 0,
     {{qa_now}}, {{qa_now}})
ON CONFLICT (project_id, record_id) DO NOTHING;
'@
    }
    'seedBulk' {
      return @'
INSERT INTO memory_records
    (record_id, content_key, project_id, kind, text, source_excerpt, source_span_ids,
     trust, reinforcement_count, created_at, last_seen_at)
SELECT 'qa-bulk-' || g, 'qa-bulk-' || g, {{qa_project}}, 'episode', {{qa_text}},
       {{qa_excerpt}} || ' ' || g, ARRAY[{{qa_span}}]::text[], 'observation', 0,
       CASE WHEN g % 2 = 0 THEN {{qa_now}} ELSE {{qa_now_prev}} END, {{qa_now}}
  FROM generate_series(1, {{=qa_count}}) AS g
ON CONFLICT (project_id, record_id) DO NOTHING;
'@
    }
    'delete' {
      return @'
UPDATE memory_records
   SET deleted_at = {{qa_now}}
 WHERE project_id = {{qa_project}}
   AND record_id = {{qa_record}};
'@
    }
    'cleanup' {
      return @'
DELETE FROM memory_records WHERE project_id = {{qa_project}};
'@
    }
    'epoch' {
      return @'
SELECT count(*) AS total,
       count(*) FILTER (WHERE deleted_at IS NULL) AS live,
       coalesce(max(created_at), '') AS newest_created,
       coalesce(max(deleted_at), '') AS newest_deleted,
       coalesce(max(last_seen_at), '') AS newest_seen
  FROM memory_records
 WHERE project_id = {{qa_project}};
'@
    }
    'verify' {
      return @'
SELECT record_id, left(source_excerpt, 80) AS excerpt_head, coalesce(deleted_at, '') AS deleted_at
  FROM memory_records
 WHERE project_id = {{qa_project}}
 ORDER BY created_at DESC, record_id ASC
 LIMIT 5;
'@
    }
    'span' {
      return 'SELECT span_id FROM telemetry_spans ORDER BY start_time_ns DESC LIMIT 1;'
    }
  }
}

function Get-EpochRow {
  param([string]$ProjectId)
  return (Invoke-Psql -Csv -Sql (Get-SqlTemplate -Name 'epoch') -Vars @{ qa_project = $ProjectId })
}

# ---------------------------------------------------------------------------
# Actions that write (Seed / SeedBulk / Delete / Cleanup).
# ---------------------------------------------------------------------------
function Invoke-Seed {
  $excerpt = if ($Shape -eq 'identifier') { $script:IdentifierExcerpt } else { $script:TemplateExcerpt }
  if ([string]::IsNullOrWhiteSpace($Project)) { $Project = New-OwnProjectId }
  Assert-OwnScope -ProjectId $Project

  # The SEARCHABLE column: the identifier lives in `text` (what `tsv` is generated from), not only in
  # the excerpt (round-1 lever defect 1). Printed, so the tester can quote what became searchable.
  $corpusText = Get-CorpusText

  $recordId = ('qa-seed-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
  $span = Get-SeedSpanId
  $now = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.ffffffZ')

  $null = Invoke-Psql -Sql (Get-SqlTemplate -Name 'seed') -Vars @{
    qa_record  = $recordId
    qa_project = $Project
    qa_text    = $corpusText
    qa_excerpt = $excerpt
    qa_span    = $span
    qa_session = $SessionId
    qa_now     = $now
  }

  Write-Info ("SEEDED project={0} record={1} span={2} shape={3}" -f $Project, $recordId, $span, $Shape)
  Write-Info ("SEEDED text={0}" -f $corpusText)
  Write-Info ("SEEDED excerpt={0}" -f $excerpt)
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-SeedBulk {
  if ([string]::IsNullOrWhiteSpace($Project)) { $Project = New-OwnProjectId }
  Assert-OwnScope -ProjectId $Project
  if ($Count -lt 1 -or $Count -gt 200000) { throw "refused: -Count $Count is outside 1..200000" }

  $span = Get-SeedSpanId
  $now = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.ffffffZ')
  # ONE second earlier: `created_at` therefore takes TWO distinct values across the population, so the
  # product's `ORDER BY rank DESC, created_at DESC, record_id ASC` tie-break is LIVE at BOTH remaining
  # keys (a constant created_at would leave the middle key unexercised - round-1 fix plan ST-QA-1).
  $nowPrev = ([DateTime]::UtcNow.AddSeconds(-1)).ToString('yyyy-MM-ddTHH:mm:ss.ffffffZ')
  $excerpt = if ($Shape -eq 'identifier') { $script:IdentifierExcerpt } else { $script:TemplateExcerpt }
  $corpusText = Get-CorpusText

  $null = Invoke-Psql -Sql (Get-SqlTemplate -Name 'seedBulk') -Vars @{
    qa_project  = $Project
    qa_text     = $corpusText
    qa_excerpt  = $excerpt
    qa_span     = $span
    qa_count    = "$Count"
    qa_now      = $now
    qa_now_prev = $nowPrev
  }

  Write-Info ("SEEDED_BULK project={0} requested={1} span={2} shape={3}" -f $Project, $Count, $span, $Shape)
  Write-Info ("SEEDED_BULK text={0}" -f $corpusText)
  Write-Info ("SEEDED_BULK created_at_buckets=2 newest={0} previous={1} tie_break=rank DESC, created_at DESC, record_id ASC" -f $now, $nowPrev)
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

  $null = Invoke-Psql -Sql (Get-SqlTemplate -Name 'delete') -Vars @{ qa_now = $now; qa_project = $Project; qa_record = $Record }

  Write-Info ("DELETED project={0} record={1} deleted_at={2}" -f $Project, $Record, $now)
  Write-Info 'AFTER:'
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-Cleanup {
  Assert-OwnScope -ProjectId $Project
  $before = Get-EpochRow -ProjectId $Project
  $null = Invoke-Psql -Sql (Get-SqlTemplate -Name 'cleanup') -Vars @{ qa_project = $Project }
  Write-Info ("CLEANED project={0}" -f $Project)
  Write-Info 'BEFORE:'
  $before | ForEach-Object { Write-Info $_ }
  Write-Info 'AFTER:'
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
}

function Invoke-Verify {
  # READ-ONLY: accepts any non-blank project id (F-20's corpus poll reads a PRODUCT project's epoch).
  Assert-ProjectId -ProjectId $Project
  Get-EpochRow -ProjectId $Project | ForEach-Object { Write-Info $_ }
  Invoke-Psql -Csv -Sql (Get-SqlTemplate -Name 'verify') -Vars @{ qa_project = $Project } | ForEach-Object { Write-Info $_ }
}

# ---------------------------------------------------------------------------
# PostgreSQL stop / start (the AC-3 lever): the env's OWN managed cluster, bounded, then PROBED.
# ---------------------------------------------------------------------------
function Test-PortOpen {
  param([int]$Port, [int]$TimeoutMs = 500)
  # The LAST probe error is recorded so a genuine failure is distinguishable from a slow start: an
  # unexplained "-1" reads as a product outage and is not (round-1 defect 5).
  $script:LastProbeError = ''
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $async.AsyncWaitHandle.WaitOne($TimeoutMs)) {
      $script:LastProbeError = 'connect timed out'
      return $false
    }
    $client.EndConnect($async)
    return $true
  } catch {
    $script:LastProbeError = $_.Exception.Message
    return $false
  } finally {
    try { $client.Close() } catch { }
  }
}

function Wait-PortState {
  param(
    [int]$Port,
    [bool]$Open,
    [int]$Seconds,
    [int]$ProgressEverySec = 0,
    [string]$Label = 'port'
  )
  $watch = [System.Diagnostics.Stopwatch]::StartNew()
  $nextReport = $ProgressEverySec
  while ($watch.Elapsed.TotalSeconds -lt $Seconds) {
    if ((Test-PortOpen -Port $Port) -eq $Open) { return [int]$watch.ElapsedMilliseconds }
    if ($ProgressEverySec -gt 0 -and $watch.Elapsed.TotalSeconds -ge $nextReport) {
      $errorText = $(if ($script:LastProbeError) { $script:LastProbeError } else { 'none' })
      $want = $(if ($Open) { 'ACCEPTING' } else { 'CLOSED' })
      Write-Info ("  {0} probe {1}s/{2}s: port {3} is not yet {4} (last probe error: {5})" -f $Label, [int]$watch.Elapsed.TotalSeconds, $Seconds, $Port, $want, $errorText)
      $nextReport += $ProgressEverySec
    }
    Start-Sleep -Milliseconds 500
  }
  return -1
}

# The RUNNING marker: `postmaster.pid` exists only while the cluster is up. Used by StopDb.
function Resolve-PgDataDirForStop {
  param([string]$Root)
  if ([string]::IsNullOrWhiteSpace($Root)) { throw 'refused: no env root resolved, so no data dir can be named' }
  $dataDir = Join-Path $Root 'postgres'
  $pidFile = Join-Path $dataDir 'postmaster.pid'
  if (-not (Test-Path -LiteralPath $pidFile -PathType Leaf)) {
    throw "refused: $pidFile is absent - '$dataDir' is not this env's RUNNING cluster data dir (nothing to stop; the env root is derived, never guessed)"
  }
  return $dataDir
}

# The INITIALISED marker: `PG_VERSION` is written by initdb and SURVIVES a stop, which is what makes
# "start it again" reachable after StopDb removed the pid file (round 1 defect 3). The pid file is
# deliberately NOT accepted as a substitute here, and this predicate is not a relaxation of the stop one.
function Resolve-PgDataDirForStart {
  param([string]$Root)
  if ([string]::IsNullOrWhiteSpace($Root)) { throw 'refused: no env root resolved, so no data dir can be named' }
  $dataDir = Join-Path $Root 'postgres'
  $versionFile = Join-Path $dataDir 'PG_VERSION'
  if (-not (Test-Path -LiteralPath $versionFile -PathType Leaf)) {
    throw "refused: $versionFile is absent - '$dataDir' is not an initialised PostgreSQL data dir for this env (refused rather than started against a guessed path)"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $dataDir 'base') -PathType Container)) {
    throw "refused: $dataDir carries PG_VERSION but no 'base' directory - refused rather than started against a partial data dir"
  }
  return $dataDir
}

function Invoke-StopDb {
  Assert-PgTools
  $dataDir = Resolve-PgDataDirForStop -Root $Root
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

# The ONE construction of the `pg_ctl start` invocation, so the self-test can assert the PORT is carried
# without starting anything. `-o "-p <port>"` is what binds the env's ephemeral port: `pg_ctl -D <data>`
# with no `-o` brings the cluster back on the data dir's default (5432) while the app's pool is pinned to
# the env's port, so "the cluster returns" is unobservable (round-1 testing, third fixture finding).
function Get-PgCtlStartArgs {
  param(
    [string]$DataDir,
    [string]$LogFile,
    [int]$Port,
    [int]$WaitSec = 60
  )
  if ([string]::IsNullOrWhiteSpace($DataDir)) { throw 'refused: no data dir for the start invocation' }
  if ([string]::IsNullOrWhiteSpace($LogFile)) { throw 'refused: no log file for the start invocation' }
  if ($Port -le 0 -or $Port -gt 65535) {
    throw ("refused: the start invocation needs this env's PostgreSQL port (got {0}) - without the postmaster option the cluster binds its default 5432 and the app never reconnects" -f $Port)
  }
  if ($WaitSec -lt 5) { throw "refused: -WaitSec $WaitSec is below 5" }
  return @('-D', $DataDir, '-l', $LogFile, '-o', ("-p {0}" -f $Port), '-w', '-t', "$WaitSec", 'start')
}

function Invoke-StartDb {
  Assert-PgTools
  $dataDir = Resolve-PgDataDirForStart -Root $Root
  $logFile = Join-Path $dataDir 'qa-restart.log'
  $startArgs = Get-PgCtlStartArgs -DataDir $dataDir -LogFile $logFile -Port $script:PgPort -WaitSec $WaitSec
  Write-Info ("STARTING data_dir={0} log={1} invocation={2} {3}" -f $dataDir, $logFile, $script:PgCtlBin, ($startArgs -join ' '))

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $script:PgCtlBin @startArgs 2>&1 } finally { $ErrorActionPreference = $previous }
  $code = $LASTEXITCODE
  foreach ($line in @($out)) { Write-Info ("  pg_ctl: {0}" -f $line) }
  if ($code -eq 0) {
    Write-Info '  pg_ctl: exit 0 (attested, NOT sufficient - the acceptance poll below is the readiness reading)'
  } else {
    Write-Info ("  pg_ctl: exit {0} (still polling - pg_ctl's -w false-negatives on this env; round-1 defect 5)" -f $code)
  }

  # The acceptance poll is the READINESS reading, and it gets its own budget (`-ReadySec`, 120 s by
  # default): pg_ctl reports `servidor iniciado` while the port serves a minute later, and the old
  # 60 s poll refused a cluster that was about to be healthy (round-1 defect 5). Progress and the
  # last probe error are printed so a genuine failure stays distinguishable from a slow start.
  $openMs = Wait-PortState -Port $script:PgPort -Open $true -Seconds $ReadySec -ProgressEverySec 10 -Label 'START'
  if ($openMs -lt 0) {
    $lastError = $(if ($script:LastProbeError) { $script:LastProbeError } else { 'none' })
    Write-Fail ("the port {0} does not ACCEPT connections {1}s after pg_ctl start (pg_ctl exit {2}) - 'when PostgreSQL returns' cannot be graded. The FULL -ReadySec budget was spent and the last probe error is '{3}'. Invocation: {4}. Read {5}" -f $script:PgPort, $ReadySec, $code, $lastError, ($startArgs -join ' '), $logFile)
    exit 3
  }

  # Second, INDEPENDENT channel: the port the SERVER itself recorded in `postmaster.pid` line 4 (the same
  # reader the app's own port repair uses). A cluster that came back on its default port would accept on a
  # port we are not probing, so this cross-check names the wrong-port start instead of reporting a timeout.
  $pidFile = Join-Path $dataDir 'postmaster.pid'
  $boundPort = Read-PgPostmasterPidPort -EnvRoot $Root
  if ($boundPort -le 0) {
    Write-Fail ("pg_ctl reported start and port {0} accepts, but {1} has no readable line 4 - the bound port is UNVERIFIED (refusing to report DB_STARTED without it)" -f $script:PgPort, $pidFile)
    exit 3
  }
  if ($boundPort -ne $script:PgPort) {
    Write-Fail ("the cluster came back on port {0} but this env serves {1}: the app's pool is pinned to {1}, so 'the cluster returns' is NOT achieved. Invocation: {2}" -f $boundPort, $script:PgPort, ($startArgs -join ' '))
    exit 3
  }
  Write-Info ("DB_STARTED port={0} bound_port={1} open_after_ms={2} pg_ctl_exit={3}" -f $script:PgPort, $boundPort, $openMs, $code)
}

function Assert-PgTools {
  if (-not $script:PgCtlBin) {
    Write-Fail ("pg_ctl.exe not found. Probed: the psql sibling directory, PATH, and `$env:APPDATA\com.fredo.app\postgres-install / `$env:LOCALAPPDATA\com.fredo.app\postgres-install. Bring the env up with dev-env.ps1 first (the managed cluster ships its own binaries), then re-run.")
    exit 2
  }
}

# ---------------------------------------------------------------------------
# The block read (F-20/F-22's content, F-24's seam reading, F-32/F-35's down-window reply): a CLIENT
# of the shipped `memory_block` command. Read-only, so ANY project id is accepted.
# ---------------------------------------------------------------------------
function Resolve-PipeNameArg {
  # Precedence (fix-plan ST-QA-2): `-PipeName` -> manifest `pipe` -> `FREDO_CLI_PIPE` -> a name
  # derived from the manifest's `envId` -> the shipped literal `fredo-ipc`.
  # The result carries its SOURCE and every caller PRINTS both, so a wrong read is visible instead of
  # looking like a product outage.
  param([string]$Root = '')
  if (-not [string]::IsNullOrWhiteSpace($PipeName)) {
    return @{ Name = (ConvertTo-PipeName -Value $PipeName); Source = 'argument -PipeName' }
  }
  $manifestPipe = Read-ManifestPipe -Root $Root
  if ($manifestPipe) {
    return @{ Name = $manifestPipe; Source = ("manifest pipe ({0})" -f (Join-Path $Root 'manifest.json')) }
  }
  if (-not [string]::IsNullOrWhiteSpace($env:FREDO_CLI_PIPE)) {
    return @{ Name = (ConvertTo-PipeName -Value $env:FREDO_CLI_PIPE); Source = 'environment FREDO_CLI_PIPE' }
  }
  $envId = Read-ManifestEnvId -Root $Root
  if ($envId) {
    return @{ Name = ("fredo-ipc-{0}" -f $envId); Source = 'derived from the manifest envId (the manifest carries no pipe field)' }
  }
  return @{ Name = 'fredo-ipc'; Source = 'shipped literal (no -PipeName, no manifest pipe, no FREDO_CLI_PIPE)' }
}

function Invoke-Block {
  Assert-ProjectId -ProjectId $Project
  $pipe = Resolve-PipeNameArg -Root (Get-EnvRootBestEffort)
  $name = $pipe.Name
  $pipeSource = $pipe.Source
  $timeoutMs = 2000
  if ($Repeat -lt 1 -or $Repeat -gt 50) { throw "refused: -Repeat $Repeat is outside 1..50" }

  $request = [ordered]@{
    type       = 'memory_block'
    project_id = $Project
    session_id = $(if ([string]::IsNullOrWhiteSpace($SessionId)) { $null } else { $SessionId })
  }
  $json = $request | ConvertTo-Json -Compress
  Write-Info ("BLOCK_REQUEST pipe={0} pipe_source={1} request={2}" -f $name, $pipeSource, $json)

  $elapsed = @()
  for ($i = 1; $i -le $Repeat; $i++) {
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    $client = New-Object System.IO.Pipes.NamedPipeClientStream('.', $name, [System.IO.Pipes.PipeDirection]::InOut)
    try {
      try {
        $client.Connect($timeoutMs)
      } catch {
        Write-Fail ("PIPE_UNREACHABLE name={0} pipe_source={1} attempt={2} - is the app running on this env? The block path is only readable while the app serves the pipe. A name resolved from the wrong SOURCE is a lever defect, not a product outage." -f $name, $pipeSource, $i)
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
# The recall read (F-47..F-50, F-55..F-59, F-66): a CLIENT of the shipped `memory_recall` command.
# Read-only, so ANY project id is accepted - the same rule as the block read. It is the SIBLING of
# `-Action Block`: one NDJSON line on the existing pipe, exactly ONE reply line, a bounded wait.
# ---------------------------------------------------------------------------
function Get-RecallRequestLine {
  param(
    [string]$ProjectId,
    [string]$SessionId,
    [string]$Query,
    [int]$Limit
  )
  # The ONE request-line builder: Invoke-Recall sends exactly this string and the self-test asserts
  # it, so the fixture's control reaches its subject instead of re-deriving the shape (G-577).
  $request = [ordered]@{
    type       = 'memory_recall'
    project_id = $ProjectId
    session_id = $(if ([string]::IsNullOrWhiteSpace($SessionId)) { $null } else { $SessionId })
    query      = $Query
    limit      = $Limit
  }
  return ($request | ConvertTo-Json -Compress)
}

function Invoke-Recall {
  Assert-ProjectId -ProjectId $Project
  if ([string]::IsNullOrWhiteSpace($Query)) {
    throw 'refused: -Action Recall requires -Query (the tool schema requires 1..512 chars)'
  }
  if ($Query.Length -gt 512) {
    throw ("refused: -Query is {0} chars; the tool schema's own bound is 512" -f $Query.Length)
  }
  if ($Limit -lt 1 -or $Limit -gt 20) {
    throw ("refused: -Limit {0} is outside the tool schema's 1..20" -f $Limit)
  }
  if ($Repeat -lt 1 -or $Repeat -gt 50) { throw "refused: -Repeat $Repeat is outside 1..50" }

  $pipe = Resolve-PipeNameArg -Root (Get-EnvRootBestEffort)
  $name = $pipe.Name
  $pipeSource = $pipe.Source
  # The recall path's own end-to-end ceiling is 1500 ms; a 3000 ms pipe wait therefore covers one
  # full bound with margin, and a round trip that needs more than 3000 ms is the no-retry ceiling
  # being breached rather than a slow drive.
  $timeoutMs = 3000
  $json = Get-RecallRequestLine -ProjectId $Project -SessionId $SessionId -Query $Query -Limit $Limit
  Write-Info ("RECALL_REQUEST pipe={0} pipe_source={1} request={2}" -f $name, $pipeSource, $json)

  $elapsed = @()
  for ($i = 1; $i -le $Repeat; $i++) {
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    $client = New-Object System.IO.Pipes.NamedPipeClientStream('.', $name, [System.IO.Pipes.PipeDirection]::InOut)
    try {
      try {
        $client.Connect($timeoutMs)
      } catch {
        Write-Fail ("PIPE_UNREACHABLE name={0} pipe_source={1} attempt={2} - the app must be running on this env. A recall against a LIVE app with a STOPPED cluster answers state=Unreachable over a working pipe; an unreachable pipe is a drive failure, not a product reading, and a name from the wrong SOURCE is a lever defect." -f $name, $pipeSource, $i)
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
      Write-Info ("RECALL_REPLY attempt={0} elapsed_ms={1} line={2}" -f $i, [int]$watch.ElapsedMilliseconds, $line)

      # The reading the rows quote: the state token, the diagnostic reason (Unestablished only), the
      # count and the recordId SEQUENCE (the determinism row compares sequences, not sets).
      $state = 'unparsed'
      $reason = ''
      $count = ''
      $ids = ''
      try {
        $obj = $line | ConvertFrom-Json
        if ($null -eq $obj.data) {
          $state = 'no-data'
        } else {
          if ($null -ne $obj.data.state) { $state = [string]$obj.data.state }
          if ($null -ne $obj.data.reason) { $reason = [string]$obj.data.reason }
          if ($null -ne $obj.data.count) { $count = [string]$obj.data.count }
          if ($null -ne $obj.data.rows) { $ids = (@($obj.data.rows | ForEach-Object { $_.recordId }) -join ',') }
        }
      } catch {
        $state = 'unparsable'
      }
      Write-Info ("RECALL_READ attempt={0} state={1} reason={2} count={3} ids={4}" -f $i, $state, $reason, $count, $ids)
    } finally {
      try { $client.Dispose() } catch { }
    }
  }

  if ($elapsed.Count -gt 1) {
    $sorted = @($elapsed | Sort-Object)
    $p95Index = [Math]::Min($sorted.Count - 1, [Math]::Ceiling(0.95 * $sorted.Count) - 1)
    Write-Info ("RECALL_LATENCY repeats={0} each_ms={1} p95_ms={2} max_ms={3}" -f $elapsed.Count, ($elapsed -join ','), $sorted[$p95Index], $sorted[$sorted.Count - 1])
  }
}

# ---------------------------------------------------------------------------
# SelfTest: hermetic controls (no psql, no cluster, no pipe).
# ---------------------------------------------------------------------------
function Invoke-SelfTest {
  $failures = @()
  $controls = 0

  # 1: the identifier corpus carries a marker character AND the literal tag - in BOTH the excerpt and
  #    the SEARCHABLE `text` (round-1 lever defect 1: the identifier used to live only in the excerpt,
  #    so `tsv` - generated from `text` alone - could never match it).
  $controls++
  if (-not (Test-HasMarker -Text $script:IdentifierExcerpt)) { $failures += 'the identifier corpus carries no structure-marker character, so AC-1 has nothing to tag' }
  if ($script:IdentifierExcerpt.IndexOf('rtdb-ingest-classifier', [System.StringComparison]::Ordinal) -lt 0) { $failures += 'the identifier corpus does not carry the literal tag rtdb-ingest-classifier' }
  if ($script:IdentifierText.IndexOf('rtdb-ingest-classifier', [System.StringComparison]::Ordinal) -lt 0) { $failures += 'the identifier TEXT (the column tsv is generated from) does not carry the literal tag' }
  if ($script:IdentifierText -cnotmatch '^Agent session "rtdb-ingest-classifier drawer 14" with agent qa on provider fixture: 3 visible turn\(s\), 1 user dispatch\(es\), started_at_ns 0\.$') {
    $failures += "the identifier TEXT does not mirror the projection's sentence shape (episode_text): $($script:IdentifierText)"
  }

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

  # 4: the WRITE scope guard, BOTH directions (one that refuses everything proves nothing).
  #    `QA-3143-x` must be refused: the pattern is case-sensitive, so an uppercase id is outside it.
  $controls++
  foreach ($bad in @('unscoped', 'prj_product', 'qa-3144-x', 'QA-3143-x', 'qa-3143-ABC', '')) {
    $refused = $false
    try { Assert-OwnScope -ProjectId $bad } catch { $refused = $true }
    if (-not $refused) { $failures += "the WRITE scope guard ACCEPTED '$bad'" }
  }
  $accepted = $true
  try { Assert-OwnScope -ProjectId 'qa-3143-abc123' } catch { $accepted = $false }
  if (-not $accepted) { $failures += "the WRITE scope guard refused this fixture's own id 'qa-3143-abc123'" }

  # 5: the READ path accepts a PRODUCT project id (F-20/F-22 read a real session's project) and refuses
  #    only a blank one - the mirror control for the write guard.
  $controls++
  $readOk = $true
  try { Assert-ProjectId -ProjectId '4a767d7de4a1a236341da3711a0c42c5e8a72291' } catch { $readOk = $false }
  if (-not $readOk) { $failures += 'the READ path refused a product project id (a block read is not a write)' }
  $readRefused = $false
  try { Assert-ProjectId -ProjectId '' } catch { $readRefused = $true }
  if (-not $readRefused) { $failures += 'the READ path accepted a blank project id' }

  # 6: the generated id is inside the write guard (case-sensitively).
  $controls++
  $generated = New-OwnProjectId
  if ($generated -cnotmatch $script:OwnScopePattern) { $failures += "the generated project id '$generated' fails the fixture's own guard" }

  # 7: every SQL TEXT is write-scoped to memory_records and free of DDL / telemetry writes.
  $controls++
  $names = @('seed', 'seedBulk', 'delete', 'cleanup', 'epoch', 'verify', 'span')
  $sqlTexts = @{}
  foreach ($n in $names) { $sqlTexts[$n] = (Get-SqlTemplate -Name $n) }
  foreach ($n in $names) {
    $sql = $sqlTexts[$n]
    if ($sql -match '(?i)\b(CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE)\b') {
      $failures += "the '$n' SQL text carries DDL - the fixture writes only memory_records"
    }
    if ($sql -match '(?i)(INSERT\s+INTO\s+telemetry_|UPDATE\s+telemetry_|DELETE\s+FROM\s+telemetry_)') {
      $failures += "the '$n' SQL text writes a telemetry table - forbidden"
    }
  }
  $memoryWrites = @($names | Where-Object { $sqlTexts[$_] -match '(?i)^\s*(INSERT INTO memory_records|UPDATE memory_records|DELETE FROM memory_records)' })
  if ($memoryWrites.Count -ne 4) { $failures += ("expected exactly 4 memory_records write statements, found {0}: {1}" -f $memoryWrites.Count, ($memoryWrites -join ',')) }

  # 8: every template EXPANDS with no leftover placeholder and no psql ':' reference, and the literal
  #    quoting neutralises a quote payload (the round 1 defect: `psql -c` never interpolates `:'var'`).
  $controls++
  $sampleVars = @{
    qa_record   = 'qa-seed-00000000'
    qa_project  = 'qa-3143-selftest'
    qa_text     = $script:TemplateText
    qa_excerpt  = $script:IdentifierExcerpt
    qa_span     = '0123456789abcdef'
    qa_session  = ''
    qa_now      = '2026-12-13T00:00:00.000000Z'
    qa_now_prev = '2026-12-12T23:59:59.000000Z'
    qa_count    = '10000'
  }
  foreach ($n in $names) {
    try {
      $expanded = Expand-SqlTemplate -Sql $sqlTexts[$n] -Vars $sampleVars
      if ($expanded.Contains('{{')) { $failures += "the '$n' expansion left a placeholder behind" }
      if ($expanded -cmatch ":'") { $failures += "the '$n' expansion still carries a psql ':' reference, which 'psql -c' never interpolates" }
    } catch {
      $failures += "the '$n' expansion threw: $($_.Exception.Message)"
    }
  }
  $escaped = ConvertTo-SqlLiteral -Value "a'b"
  if ($escaped -ne "'a''b'") { $failures += "the SQL literal quoting did not double a quote (got $escaped)" }
  $payload = "x'; DROP TABLE memory_records; --"
  $quoted = ConvertTo-SqlLiteral -Value $payload
  if ($quoted -ne "'x''; DROP TABLE memory_records; --'") { $failures += "the SQL literal quoting did not neutralise a quote payload (got $quoted)" }
  if (($quoted.Trim("'") -replace "''", "'") -ne $payload) { $failures += 'the SQL literal quoting lost characters from the payload' }
  $nullRendered = ConvertTo-SqlLiteral -Value $null
  if ($nullRendered -ne 'NULL') { $failures += "a null value did not render as the SQL NULL keyword (got $nullRendered)" }

  # 9: the action set is closed (a new action must be added here as well as to the parameter).
  $controls++
  $known = @('Seed', 'SeedBulk', 'Delete', 'Cleanup', 'StopDb', 'StartDb', 'Block', 'Recall', 'Verify', 'SelfTest')
  if ($known -notcontains $Action) { $failures += "the action '$Action' is not in the closed set" }
  if ($known.Count -ne 10) { $failures += ("the declared action count moved ({0})" -f $known.Count) }

  # 10: the pipe name derivation from the ENVIRONMENT, both directions (`-Root ''` disables the
  #     manifest rung, so this grades the rung it names and nothing else).
  $controls++
  $previousPipe = $env:FREDO_CLI_PIPE
  try {
    $env:FREDO_CLI_PIPE = '\\.\pipe\fredo-ipc-test'
    $derived = Resolve-PipeNameArg -Root ''
    if ($derived.Name -ne 'fredo-ipc-test') { $failures += "the pipe name was not derived from FREDO_CLI_PIPE (got '$($derived.Name)')" }
    if ($derived.Source -cnotmatch 'FREDO_CLI_PIPE') { $failures += "the env-derived pipe did not name its source (got '$($derived.Source)')" }
    $env:FREDO_CLI_PIPE = ''
    $defaulted = Resolve-PipeNameArg -Root ''
    if ($defaulted.Name -ne 'fredo-ipc') { $failures += "the pipe name did not default to 'fredo-ipc' (got '$($defaulted.Name)')" }
    if ($defaulted.Source -cnotmatch 'shipped literal') { $failures += "the defaulted pipe did not name its source (got '$($defaulted.Source)')" }
  } finally {
    if ($null -eq $previousPipe) { Remove-Item Env:\FREDO_CLI_PIPE -ErrorAction SilentlyContinue } else { $env:FREDO_CLI_PIPE = $previousPipe }
  }

  # 11: the two DATA-DIR predicates, driven in BOTH directions on a scratch env root: a dir with
  #     PG_VERSION + base but NO postmaster.pid must be STARTABLE and NOT stoppable; adding the pid
  #     file must make it stoppable too. This is the hermetic grade for round 1 defect 3.
  $controls++
  $scratch = Join-Path ([System.IO.Path]::GetTempPath()) ('fredo-memory-seed-' + [Guid]::NewGuid().ToString('N'))
  try {
    $scratchPg = Join-Path $scratch 'postgres'
    New-Item -ItemType Directory -Path (Join-Path $scratchPg 'base') -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $scratchPg 'PG_VERSION'), "18`n", (New-Object System.Text.UTF8Encoding($false)))

    $startDir = ''
    try { $startDir = Resolve-PgDataDirForStart -Root $scratch } catch { $failures += "the START predicate refused an initialised data dir with no pid file: $($_.Exception.Message)" }
    if ($startDir -ne $scratchPg) { $failures += "the START predicate did not return the data dir (got '$startDir')" }
    $stopRefused = $false
    try { $null = Resolve-PgDataDirForStop -Root $scratch } catch { $stopRefused = $true }
    if (-not $stopRefused) { $failures += 'the STOP predicate ACCEPTED a data dir with no postmaster.pid (the running marker must stay required)' }

    [System.IO.File]::WriteAllText((Join-Path $scratchPg 'postmaster.pid'), "4242`nC:\data`n1700000000`n61555`nready`n", (New-Object System.Text.UTF8Encoding($false)))
    $stopDir = ''
    try { $stopDir = Resolve-PgDataDirForStop -Root $scratch } catch { $failures += "the STOP predicate refused a running data dir: $($_.Exception.Message)" }
    if ($stopDir -ne $scratchPg) { $failures += "the STOP predicate did not return the data dir (got '$stopDir')" }

    # CONTROL: a dir without PG_VERSION must be refused by BOTH (refuse-everything is not the goal,
    # refuse-everything-else is).
    $empty = Join-Path $scratch 'empty'
    New-Item -ItemType Directory -Path (Join-Path $empty 'postgres') -Force | Out-Null
    $startRefused = $false
    try { $null = Resolve-PgDataDirForStart -Root $empty } catch { $startRefused = $true }
    if (-not $startRefused) { $failures += 'the START predicate ACCEPTED a directory that is not a PostgreSQL data dir' }
  } catch {
    $failures += "the data-dir predicate control threw: $($_.Exception.Message)"
  } finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
  }

  # 12: the START INVOCATION carries the resolved PORT (`-o "-p <port>"`). The data-dir control above
  #     cannot see this defect (it grades the path, not the command), which is exactly how a wrong-port
  #     start escaped a green self-test. The predicate must be FAILABLE: the pre-fix invocation (no `-o`
  #     pair) must NOT satisfy it, and port 0 must be refused rather than defaulted.
  $controls++
  try {
    $startInv = Get-PgCtlStartArgs -DataDir 'C:\qa\postgres' -LogFile 'C:\qa\postgres\qa-restart.log' -Port 55136 -WaitSec 60
    $joined = $startInv -join ' '
    if ($joined -cnotmatch '(^|\s)-o\s+-p\s+55136(\s|$)') {
      $failures += 'the START invocation does not carry the resolved port through -o "-p <port>" (got: ' + $joined + ')'
    }
    if ($joined -cnotmatch '(^|\s)start$') {
      $failures += "the START invocation does not end in the 'start' verb (got: $joined)"
    }
    if ($joined -cnotmatch '(^|\s)-D\s') {
      $failures += "the START invocation does not name the data dir (got: $joined)"
    }
    $oldJoined = (@('-D', 'C:\qa\postgres', '-l', 'C:\qa\postgres\qa-restart.log', '-w', '-t', '60', 'start') -join ' ')
    if ($oldJoined -cmatch '(^|\s)-o\s+-p\s+55136(\s|$)') {
      $failures += 'the port predicate ALSO matches the pre-fix invocation, so it cannot discriminate the defect'
    }
    $refusedPort = $false
    try { $null = Get-PgCtlStartArgs -DataDir 'C:\qa\postgres' -LogFile 'C:\qa\postgres\qa-restart.log' -Port 0 -WaitSec 60 } catch { $refusedPort = $true }
    if (-not $refusedPort) { $failures += 'the START invocation ACCEPTED port 0 instead of refusing (a defaulted port is the defect)' }
    $refusedData = $false
    try { $null = Get-PgCtlStartArgs -DataDir '' -LogFile 'C:\qa\postgres\qa-restart.log' -Port 55136 -WaitSec 60 } catch { $refusedData = $true }
    if (-not $refusedData) { $failures += 'the START invocation ACCEPTED an empty data dir' }
  } catch {
    $failures += "the START invocation control threw: $($_.Exception.Message)"
  }

  # 13: the RECALL REQUEST LINE (`-Action Recall`, added for #3448's pull tier). The builder asserted
  #     here is the one Invoke-Recall actually sends, so the control reaches its subject (G-577).
  #     Both directions: an absent session must serialize as an EXPLICIT null (never an omitted key),
  #     a present one must carry it, the query must survive quoting as JSON, and the framing must stay
  #     exactly one line (the NDJSON contract the Rust serde pin mirrors).
  $controls++
  try {
    $expectedLine = '{"type":"memory_recall","project_id":"prj_abc123","session_id":null,"query":"rtdb ingest classifier","limit":5}'
    $actualLine = Get-RecallRequestLine -ProjectId 'prj_abc123' -SessionId '' -Query 'rtdb ingest classifier' -Limit 5
    if ($actualLine -cne $expectedLine) {
      $failures += ('the recall request line does not match the wire contract (got: ' + $actualLine + ')')
    }
    $withSession = Get-RecallRequestLine -ProjectId 'prj_abc123' -SessionId 'ses_abc' -Query 'q' -Limit 20
    if ($withSession -cnotmatch '"session_id":"ses_abc"') { $failures += 'a present session id never reached the recall request line' }
    if ($withSession -cmatch '"session_id":null') { $failures += 'the recall request line reported a null session even though one was given' }
    if ($withSession -cnotmatch '"limit":20') { $failures += 'the recall request line did not carry the requested limit' }
    foreach ($probe in @('a"b', 'back\slash', ('line' + [char]10 + 'break'))) {
      $probeLine = Get-RecallRequestLine -ProjectId 'prj_abc123' -SessionId '' -Query $probe -Limit 5
      if ($probeLine -match "[`r`n]") { $failures += 'the recall request line carries a literal line break - NDJSON is exactly one line' }
      $round = $null
      try { $round = ($probeLine | ConvertFrom-Json).query } catch { $failures += ('the recall request line did not parse as JSON: ' + $_.Exception.Message) }
      if ($null -ne $round -and $round -cne $probe) {
        $failures += ("the recall request line lost characters from a query (got '{0}')" -f $round)
      }
    }
  } catch {
    $failures += "the recall request-line control threw: $($_.Exception.Message)"
  }

  # 14: the MANIFEST pipe leg and the precedence (fix-plan ST-QA-2). A scratch manifest carrying
  #     `pipe` must beat `FREDO_CLI_PIPE` and the default; `-PipeName` must beat the manifest; a
  #     manifest WITHOUT `pipe` must fall through to the env var; with neither, the manifest's
  #     `envId` names the env; and every rung must PRINT its source (a silently defaulted name reads
  #     as a product outage when it is a lever defect).
  $controls++
  $scratchEnv = Join-Path ([System.IO.Path]::GetTempPath()) ('fredo-memory-pipe-' + [Guid]::NewGuid().ToString('N'))
  $previousPipeEnv = $env:FREDO_CLI_PIPE
  $previousPipeArg = $script:PipeName
  try {
    New-Item -ItemType Directory -Path $scratchEnv -Force | Out-Null
    [System.IO.File]::WriteAllText(
      (Join-Path $scratchEnv 'manifest.json'),
      '{"envId":"specselftest","pipe":"\\\\.\\pipe\\fredo-ipc-manifest"}',
      (New-Object System.Text.UTF8Encoding($false)))
    $env:FREDO_CLI_PIPE = '\\.\pipe\fredo-ipc-envvar'
    $script:PipeName = ''

    $fromManifest = Resolve-PipeNameArg -Root $scratchEnv
    if ($fromManifest.Name -ne 'fredo-ipc-manifest') { $failures += "the manifest pipe was not used (got '$($fromManifest.Name)')" }
    if ($fromManifest.Source -cnotmatch 'manifest') { $failures += "the manifest-derived pipe did not name its source (got '$($fromManifest.Source)')" }

    $script:PipeName = 'fredo-ipc-argument'
    $fromArgument = Resolve-PipeNameArg -Root $scratchEnv
    if ($fromArgument.Name -ne 'fredo-ipc-argument') { $failures += "-PipeName did not beat the manifest pipe (got '$($fromArgument.Name)')" }
    if ($fromArgument.Source -cnotmatch 'argument') { $failures += "-PipeName did not name its source (got '$($fromArgument.Source)')" }
    $script:PipeName = ''

    # Direction 2: a manifest with NO pipe field must fall through to the environment, never invent one.
    [System.IO.File]::WriteAllText(
      (Join-Path $scratchEnv 'manifest.json'),
      '{"envId":"specselftest"}',
      (New-Object System.Text.UTF8Encoding($false)))
    $fromEnv = Resolve-PipeNameArg -Root $scratchEnv
    if ($fromEnv.Name -ne 'fredo-ipc-envvar') { $failures += "a manifest WITHOUT a pipe field did not fall through to FREDO_CLI_PIPE (got '$($fromEnv.Name)')" }

    # ... and with no env var either, the manifest's envId names the env rather than defaulting.
    $env:FREDO_CLI_PIPE = ''
    $fromEnvId = Resolve-PipeNameArg -Root $scratchEnv
    if ($fromEnvId.Name -ne 'fredo-ipc-specselftest') { $failures += "the envId rung did not derive the env's pipe (got '$($fromEnvId.Name)')" }
    if ($fromEnvId.Source -cnotmatch 'envId') { $failures += "the envId-derived pipe did not name its source (got '$($fromEnvId.Source)')" }
  } catch {
    $failures += "the manifest pipe control threw: $($_.Exception.Message)"
  } finally {
    $script:PipeName = $previousPipeArg
    if ($null -eq $previousPipeEnv) { Remove-Item Env:\FREDO_CLI_PIPE -ErrorAction SilentlyContinue } else { $env:FREDO_CLI_PIPE = $previousPipeEnv }
    Remove-Item -LiteralPath $scratchEnv -Recurse -Force -ErrorAction SilentlyContinue
  }

  # 15: the SEEDED CORPUS IS SEARCHABLE-SHAPED (fix-plan ST-QA-1). Round-1 testing: the identifier
  #     lived only in `source_excerpt` while `tsv` is generated from `text` alone, so a seeded corpus
  #     could never match and S-11/F-47/F-59 lost their populations. This control grades the corpus
  #     SHAPE hermetically, and the bulk template's created_at variation that keeps the tie-break
  #     live at both remaining keys.
  $controls++
  $savedShape = $script:Shape
  $savedCorpusName = $script:CorpusName
  try {
    $identifierText = Get-EpisodeText -Name $script:IdentifierName
    if ($identifierText -cne $script:IdentifierText) { $failures += 'Get-EpisodeText does not reproduce the seeded identifier text' }
    if (-not (Test-HasMarker -Text $identifierText)) { $failures += 'the seeded identifier TEXT carries no structure marker, so it could never be tagged or matched' }
    if ($identifierText.IndexOf('rtdb-ingest-classifier', [System.StringComparison]::Ordinal) -lt 0) { $failures += 'the seeded identifier TEXT does not carry the query term the rows use' }

    $bulkSql = Get-SqlTemplate -Name 'seedBulk'
    if ($bulkSql.IndexOf('{{qa_text}}', [System.StringComparison]::Ordinal) -lt 0) { $failures += 'the bulk template does not write `text` from the corpus variable' }
    if ($bulkSql -cnotmatch 'CASE WHEN g % 2 = 0 THEN \{\{qa_now\}\} ELSE \{\{qa_now_prev\}\} END') {
      $failures += 'the bulk template does not vary created_at, so the (rank, created_at, record_id) tie-break is only exercised at its last key'
    }

    # The two worlds never mix: a corpus NAME on the zero-identifier shape is refused.
    $script:Shape = 'template'
    $script:CorpusName = 'rtdb-ingest-classifier'
    $mixed = ''
    try { $mixed = Get-CorpusText } catch { }
    if ($mixed) { $failures += 'a corpus name on the zero-identifier shape was ACCEPTED (the two corpora must not mix)' }

    # A name carrying a double quote is refused rather than rendering a broken quoted session.
    $script:Shape = 'identifier'
    $script:CorpusName = ''
    $quotedName = ''
    try { $quotedName = Get-EpisodeText -Name 'bad"name' } catch { }
    if ($quotedName) { $failures += 'Get-EpisodeText accepted a name carrying a double quote' }
  } catch {
    $failures += "the searchable-corpus control threw: $($_.Exception.Message)"
  } finally {
    $script:Shape = $savedShape
    $script:CorpusName = $savedCorpusName
  }

  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Output "SELFTEST FAIL: $f" }
    Write-Output 'SELFTEST: FAIL'
    exit 1
  }
  Write-Output ("SELFTEST: PASS ({0} controls: corpus markers + searchable text both directions, denylist, WRITE scope guard both directions, READ path accepts a product id, generated id, SQL write scope + no DDL/telemetry writes, SQL expansion + literal escaping, closed action set, pipe-name derivation from the environment, pipe precedence incl. the manifest leg + its source, data-dir predicates both directions, start invocation carries the port, recall request line both directions, seeded corpus searchable + tie-break live)" -f $controls)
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
    if ($Action -eq 'StartDb') {
      # After a StopDb the pid-file rung is GONE by design, so the manifest is the only automatic rung.
      Write-Fail "PostgreSQL port unresolved (0) for env root $Root. -Action StopDb removed postmaster.pid, so the pid-file repair is impossible: pass -PgPort <this env's port> (the value StopDb printed, or dev-env.ps1 -Action Status / the manifest's ports.pg), then re-run. The cluster must come back on the SAME port the app's pool is pinned to."
    } else {
      Write-Fail "PostgreSQL port unresolved (0) for env root $Root - re-resolve it (G-307): dev-env.ps1 -Action Status, then pass -PgPort or -Manifest."
    }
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
    'Recall'  { Invoke-Recall }
    'StopDb'  { Invoke-StopDb }
    'StartDb' { Invoke-StartDb }
    default   { Write-Fail "unknown action '$Action'"; exit 2 }
  }
} catch {
  Write-Fail $_.Exception.Message
  exit 3
}

exit 0
