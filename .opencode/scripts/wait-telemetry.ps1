<#
.SYNOPSIS
  Bounded polling helper: run a read-only query against the live Fredo
  PostgreSQL telemetry store until it returns at least one row, or the attempt
  budget is spent.

.DESCRIPTION
  Pipeline tooling for telemetry CONFIRM gates (e.g. `telemetry_spans`
  fixture-session / task-edge queries during live e2e). Replaces dozens of
  manual query roundtrips with ONE deterministic bounded-poll command.
  Start-Sleep happens INSIDE this script, so callers whose sandbox bans direct
  sleep can still poll safely.

  Pipeline state is served by the embedded PostgreSQL cluster (the only store
  since Spec #3005). Reads go through the managed `psql` (database `fredo`, the
  Fredo application database since Spec #3036) at the env's ephemeral PG port.
  Resolve the port with -PgPort, or -Manifest (which records ports.pg); a stale
  `ports.pg: 0` is repaired from that env's `postgres/postmaster.pid` line 4
  (G-307), so no second argument is needed -- re-run dev-env.ps1 -Action Up (or
  Status) only if the port still cannot be resolved.

  Password resolution (never logged): -PgPassword (default $env:PGPASSWORD),
  then the first non-blank line of $env:FREDO_PG_PASSWORD_FILE (the product
  seam), then the OS keychain entry (service `fredo.postgres`, account
  `loopback:password` -- read through the committed
  `.opencode/scripts/pg-credential.psm1`, never hand-rolled), then the
  documented loopback-only fallback. The resolved CHANNEL is printed to stderr
  as `PG_PASSWORD_SOURCE=<explicit|password-file|keychain|fallback>`; the secret
  itself is never printed or logged.

  Success criterion: the query returns at least one row. A bare `0` aggregate
  result (e.g. `SELECT COUNT(*) ...` with zero matches) counts as zero rows,
  so COUNT-style gates behave the same as row-returning gates.

  Exit codes:
    0  condition met (query returned >= 1 row)
    1  timeout (attempts exhausted, condition never met)
    2  usage error (query rejected, psql not found, or PG port unresolved)
    3  psql execution error on some attempt

  Read-only guardrail: only SELECT / WITH statements are accepted; DDL/DML
  keywords are rejected before any execution. The connection sets
  `default_transaction_read_only=on` and `ON_ERROR_STOP=1`, so the running app
  is never written to (the `telemetry_spans` READ-ONLY invariant holds).

.PARAMETER Query
  SQL query to poll. Required. Must start with SELECT or WITH.

.PARAMETER Attempts
  Maximum number of polling attempts. Default: 20.

.PARAMETER IntervalSec
  Seconds to sleep between attempts. Default: 15.

.PARAMETER PgPort
  PostgreSQL loopback port. >0 selects the managed-psql engine. 0 => resolve
  from -Manifest (ports.pg), then that env's postmaster.pid line 4; if still
  0 => usage error (G-307 re-resolve).

.PARAMETER Manifest
  Env process-manifest path (<env-root>/manifest.json). Resolves ports.pg when
  -PgPort is not given; its own directory is the env root whose
  postgres/postmaster.pid line 4 repairs a stale 0.

.PARAMETER PgHost
  PostgreSQL host. Default: 127.0.0.1.

.PARAMETER PgUser
  PostgreSQL user. Default: postgres.

.PARAMETER PgDatabase
  PostgreSQL database. Default: fredo (the Fredo application database, Spec #3036).

.PARAMETER PgPassword
  PostgreSQL password. Default: $env:PGPASSWORD (then the OS keychain entry,
  then FREDO_PG_PASSWORD_FILE, then the loopback-only fallback). Never printed.

.EXAMPLE
  powershell -File .opencode/scripts/wait-telemetry.ps1 -Query "SELECT session_id, span_name FROM telemetry_spans WHERE span_name='fredo.session'" -PgPort 64217 -Attempts 20 -IntervalSec 15
.EXAMPLE
  powershell -File .opencode/scripts/wait-telemetry.ps1 -Query "SELECT 1" -Manifest ".opencode/tmp/envs/spec3005/manifest.json" -Attempts 10 -IntervalSec 5
#>

param(
  # Required for a poll; optional only for -SelfTest (the instrument's own pin).
  [string]$Query,

  [ValidateRange(1, 1000)]
  [int]$Attempts = 20,

  [ValidateRange(1, 3600)]
  [int]$IntervalSec = 15,

  # PostgreSQL read lever (G-284/G-307): >0 selects the managed-psql engine.
  [int]$PgPort = 0,

  # Env process-manifest path; resolves ports.pg when -PgPort is not given, and
  # its own directory is the env root whose postmaster.pid line 4 repairs a 0.
  [string]$Manifest = "",

  [string]$PgHost = "127.0.0.1",
  [string]$PgUser = "postgres",
  [string]$PgDatabase = "fredo",
  [string]$PgPassword = $env:PGPASSWORD,

  # Run the credential/port resolver's hermetic self-test (no psql, no cluster).
  [switch]$SelfTest
)

$ErrorActionPreference = "Stop"

function Write-Info {
  param([string]$Message, [string]$Color = "Gray")
  Write-Host $Message -ForegroundColor $Color
}

function Write-Fail {
  param([string]$Message)
  Write-Host "ERROR: $Message" -ForegroundColor Red
}

# -- The ONE credential/port resolver (G-375) -----------------------------------
# Imported FIRST: both the port rung and the password rung come from it, and no
# helper re-derives either by hand. Only CHANNELS/labels are ever echoed.
$pgCredentialModule = Join-Path $PSScriptRoot "pg-credential.psm1"
if (-not (Test-Path -LiteralPath $pgCredentialModule -PathType Leaf)) {
  Write-Fail "pg-credential.psm1 not found next to wait-telemetry.ps1 (the ONE credential/port resolver)."
  exit 2
}
Import-Module $pgCredentialModule -Force -ErrorAction Stop

if ($SelfTest) {
  $selfTestOut = @(Invoke-PgCredentialSelfTest)
  $selfTestOut | ForEach-Object { Write-Host $_ }
  if ($selfTestOut -match '^SELFTEST: PASS') { exit 0 }
  exit 1
}

if ([string]::IsNullOrWhiteSpace($Query)) {
  Write-Fail "Query is required (a SELECT/WITH statement), unless -SelfTest is given."
  exit 2
}

# -- Guardrail: read-only queries only (mirrors telemetry-query.ps1) -----------
# Strip quoted string literals and identifiers BEFORE scanning, so legitimate
# SELECTs whose literals mention DML (e.g. a receiver log message containing
# the word "insert") are not false-positived (#2762 round 7). Keywords must
# appear as whole words - a column named updated_at is not UPDATE. The
# statement-shape check below (must start with SELECT / WITH) remains the
# primary read-only guarantee.
$forbiddenKeywords = @("CREATE", "ALTER", "DROP", "INSERT", "UPDATE", "DELETE", "ATTACH", "DETACH", "REPLACE", "TRUNCATE", "GRANT", "REVOKE", "COPY", "VACUUM", "REINDEX", "CLUSTER", "REFRESH", "SET", "RESET")
$scanText = $Query -replace "'(?:[^']|'')*'", "''" -replace '"(?:[^"]|"")*"', '""'

foreach ($keyword in $forbiddenKeywords) {
  if ($scanText -match "(?i)\b$keyword\b") {
    Write-Fail "query rejected: contains forbidden keyword '$keyword'. Only read-only SELECT / WITH permitted."
    exit 2
  }
}

$trimmedQuery = $Query.Trim()
if ($trimmedQuery -notmatch '^(?i)(SELECT\s|WITH\s)') {
  Write-Fail "query rejected: must start with SELECT or WITH."
  exit 2
}

# -- Resolve the env manifest (ports.pg) when -PgPort is not supplied ----------
$manifestPgPort = 0
if ($Manifest) {
  if (-not (Test-Path -LiteralPath $Manifest)) {
    Write-Fail "env manifest not found: $Manifest"
    exit 2
  }
  try {
    $manifestObj = Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json
  } catch {
    Write-Fail "env manifest is not valid JSON: $Manifest"
    exit 2
  }
  if ($manifestObj -and $manifestObj.ports) {
    $pgProp = $manifestObj.ports.PSObject.Properties["pg"]
    if ($pgProp -and $pgProp.Value) {
      $manifestPgPort = [int]$pgProp.Value
    }
  }
}

$pgPortResolution = Resolve-PgPort -ExplicitPort $PgPort -ManifestPort $manifestPgPort -Manifest $Manifest
$pgPortResolved = $pgPortResolution.Port

if ($pgPortResolved -le 0) {
  Write-Fail "PostgreSQL port unresolved (0). Re-resolve it (G-307): read pg_supervisor_status, re-run dev-env.ps1 -Action Up / Status, then pass the fresh -PgPort, or pass -Manifest pointing at the env root (its postmaster.pid line 4 is read automatically)."
  exit 2
}
if ($pgPortResolution.Source -ne "explicit") {
  [Console]::Error.WriteLine("PG_PORT_SOURCE=$($pgPortResolution.Source) PG_PORT=$pgPortResolved")
}

# -- Locate the managed psql binary -------------------------------------------
function Find-PsqlBinary {
  $paths = @()
  try {
    $cmd = Get-Command "psql" -ErrorAction Stop
    $paths += $cmd.Source
  } catch {
  }
  $installRoots = @(
    "$env:APPDATA\com.fredo.app\postgres-install",
    "$env:LOCALAPPDATA\com.fredo.app\postgres-install"
  )
  foreach ($root in $installRoots) {
    if (Test-Path -LiteralPath $root) {
      try {
        $found = Get-ChildItem -LiteralPath $root -Recurse -Filter "psql.exe" -ErrorAction SilentlyContinue
        foreach ($f in $found) {
          $paths += $f.FullName
        }
      } catch {
      }
    }
  }
  foreach ($p in $paths) {
    if (Test-Path -LiteralPath $p) {
      return $p
    }
  }
  return $null
}

$psqlBin = Find-PsqlBinary
if (-not $psqlBin) {
  Write-Fail "psql CLI not found (managed embedded PostgreSQL or PATH)."
  exit 2
}

# -- Resolve the password (never logged) ---------------------------------------
# The module was imported at the top (one resolver for the whole pipeline, G-375):
# explicit -> password file -> the OS keychain -> the documented fallback. The
# COMMITTED keychain read lives there, so no round hand-rolls credential/P-Invoke
# code again. Only the CHANNEL is echoed; the secret never reaches stdout,
# stderr, or an error string.
$pgCredential = Resolve-PgPassword -Explicit $PgPassword -PasswordFile $env:FREDO_PG_PASSWORD_FILE
$PgPassword = $pgCredential.Value
$keychainNote = if ($pgCredential.Source -eq "keychain") { "" } elseif ($pgCredential.KeychainError -ne 0) { " (keychain read failed: win32=$($pgCredential.KeychainError))" } else { "" }
[Console]::Error.WriteLine("PG_PASSWORD_SOURCE=$($pgCredential.Source)$keychainNote")
if ($pgCredential.Source -eq "fallback") {
  [Console]::Error.WriteLine("WARN: no credential from -PgPassword/env/file/keychain - using the documented loopback-only fallback (it will be rejected by a cluster that generated its own password; report this as a tooling gap with the env id/slot).")
}

# G-263: never block on an interactive password prompt; bound the connect.
$env:PGPASSWORD = $PgPassword
if (-not $env:PGCONNECT_TIMEOUT) {
  $env:PGCONNECT_TIMEOUT = "10"
}
# Read-only invariant: every transaction defaults to READ ONLY.
$env:PGOPTIONS = "-c default_transaction_read_only=on"

Write-Info "wait-telemetry: polling PostgreSQL ($PgHost`:$pgPortResolved/$PgDatabase) every ${IntervalSec}s, up to $Attempts attempt(s)" "Cyan"
Write-Info "  query: $trimmedQuery" "DarkGray"

# -- Polling loop --------------------------------------------------------------
for ($attempt = 1; $attempt -le $Attempts; $attempt++) {

  # PS 5.1: a native command with 2>&1 under $ErrorActionPreference = "Stop"
  # turns any stderr write into a terminating error - run under "Continue"
  # and surface the exit code instead (same pattern as dev-env.ps1).
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $result = & $psqlBin -X -q --no-psqlrc -w -h $PgHost -p "$pgPortResolved" -U $PgUser -d $PgDatabase -v ON_ERROR_STOP=1 --csv -c $trimmedQuery 2>&1
  } finally {
    $ErrorActionPreference = $prev
  }
  $exitCode = $LASTEXITCODE

  if ($exitCode -ne 0) {
    Write-Fail "psql failed (exit $exitCode) on attempt $attempt/$Attempts."
    foreach ($line in @($result)) {
      Write-Host "  $line" -ForegroundColor Red
    }
    exit 3
  }

  # Count result rows: non-empty output lines minus the CSV header. A bare "0"
  # is the aggregate zero case (SELECT COUNT(*) with no matches) - counts as
  # zero rows so COUNT-style gates do not trivially succeed.
  $lines = @($result | Where-Object { $_ -ne $null -and "$_".Trim() -ne "" })
  $rowCount = 0
  if ($lines.Count -gt 0) {
    # First non-empty line is the CSV header row.
    $rowCount = $lines.Count - 1
    if ($rowCount -eq 1 -and "$($lines[1])".Trim() -eq "0") {
      $rowCount = 0
    }
  }

  if ($rowCount -gt 0) {
    Write-Info "attempt $attempt/$Attempts : $rowCount row(s) - condition met" "Green"
    foreach ($line in @($lines)) {
      Write-Host "  $line"
    }
    exit 0
  }

  Write-Info "attempt $attempt/$Attempts : 0 rows"

  if ($attempt -lt $Attempts) {
    Start-Sleep -Seconds $IntervalSec
  }
}

Write-Host "TIMEOUT after $Attempts attempt(s) (interval ${IntervalSec}s) - condition not met." -ForegroundColor Red
exit 1
