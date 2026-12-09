<#
.SYNOPSIS
  The ONE PostgreSQL loopback-credential + port resolver for the pipeline's read
  helpers (`telemetry-query.ps1`, `wait-telemetry.ps1`).

.DESCRIPTION
  The managed embedded cluster generates its loopback password into the **OS
  keychain** (service `fredo.postgres`, account `loopback:password`) and rejects
  the documented fallback, so a read helper that cannot read the keychain cannot
  authenticate. Every prior round that needed a `telemetry_spans` receipt had to
  hand-roll `CredRead`/P-Invoke code under `.opencode/tmp/<issue>/` (G-375, the
  M-TELEMETRY-HELPER recurrence). This module is that code, once, committed,
  read-only, and documented.

  It also owns the PORT rung the same rounds re-derived by hand: the manifest's
  `ports.pg` is written by the launcher and can read 0 (G-307), while the server
  itself writes `<env-root>/postgres/postmaster.pid` (line 1 = postmaster PID,
  line 4 = the bound port). `Resolve-PgPort` repairs a stale manifest from that
  file, so a live round never hand-reads it.

  Precedence (unchanged from the shipped helpers, with the keychain rung added
  where it belongs -- before the fallback):

      explicit (-PgPassword; its default is $env:PGPASSWORD)
        -> the first non-blank line of $env:FREDO_PG_PASSWORD_FILE
        -> the OS keychain entry
        -> the documented loopback-only fallback

  Secrecy invariants (R-3.1/R-3.3, mirrored from the product):
    * The secret is never printed, logged, or returned inside an error message.
      `Resolve-PgPassword` returns the value to its CALLER and a separate
      `Source` label; only the label is ever echoed.
    * A keychain read failure is NAMED by its platform error code, never by the
      value it failed to read.

  Windows target name: the `keyring` crate addresses a Windows Generic credential
  as `"{account}.{service}"` (see `keyring`'s `windows.rs`
  `new_with_target(None, service, user)` -> `format!("{user}.{service}")`), so
  the product's `fredo.postgres` / `loopback:password` pair is stored under the
  target name `loopback:password.fredo.postgres`. The blob is UTF-16LE.

  Read-only by construction: `CredReadW` + `CredFree` only. This module never
  writes, deletes, or mutates a credential, and never executes caller-supplied
  code (it exposes no free-form code/command-string parameter at all).
#>

$script:PgKeyringService = 'fredo.postgres'
$script:PgKeyringAccount = 'loopback:password'
$script:PgFallbackPassword = 'fredo-loopback-fallback'
$script:LastKeychainError = 0
# Captured at module load: the order pin (control 6) reads THIS file's source.
# `$PSCommandPath` is the module path under import; `$PSScriptRoot` is the
# documented fallback (PS 5.1 sets both for a .psm1).
$script:PgCredentialModulePath = $PSCommandPath
if ([string]::IsNullOrWhiteSpace($script:PgCredentialModulePath) -and -not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
  $script:PgCredentialModulePath = Join-Path $PSScriptRoot 'pg-credential.psm1'
}

# Windows CredReadW / CredFree. A fixed, named API pair -- not a code seam.
$script:PgKeychainSource = @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class FredoPgKeychain
{
    private const uint CRED_TYPE_GENERIC = 1;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIALW
    {
        public uint Flags;
        public uint Type;
        public IntPtr TargetName;
        public IntPtr Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public IntPtr TargetAlias;
        public IntPtr UserName;
    }

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, uint type, uint flags, out IntPtr credential);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern void CredFree(IntPtr credential);

    /// The last Win32 error code observed by Read (0 when the last read
    /// succeeded). An error code is metadata about the store, never the secret.
    public static int LastError;

    /// Read the generic credential named `target`; null when it is absent or
    /// unreadable. Never throws: a keychain that cannot be read is reported
    /// through LastError so the caller can NAME the failure.
    public static string Read(string target)
    {
        IntPtr ptr = IntPtr.Zero;
        LastError = 0;
        try
        {
            if (!CredRead(target, CRED_TYPE_GENERIC, 0, out ptr))
            {
                LastError = Marshal.GetLastWin32Error();
                return null;
            }
            var cred = (CREDENTIALW)Marshal.PtrToStructure(ptr, typeof(CREDENTIALW));
            if (cred.CredentialBlobSize == 0 || cred.CredentialBlob == IntPtr.Zero)
            {
                return null;
            }
            if ((cred.CredentialBlobSize % 2) != 0)
            {
                LastError = 87; // ERROR_INVALID_PARAMETER: not a UTF-16 blob
                return null;
            }
            var bytes = new byte[(int)cred.CredentialBlobSize];
            Marshal.Copy(cred.CredentialBlob, bytes, 0, bytes.Length);
            var text = Encoding.Unicode.GetString(bytes);
            return (text.Length == 0) ? null : text;
        }
        catch
        {
            return null;
        }
        finally
        {
            if (ptr != IntPtr.Zero) { CredFree(ptr); }
        }
    }
}
'@

function Get-PgKeyringTargetName {
  # `keyring`'s Windows target name for a (service, account) pair.
  return ("{0}.{1}" -f $script:PgKeyringAccount, $script:PgKeyringService)
}

function Test-PgKeychainDisabled {
  # Mirrors the product's seam: a non-blank value other than 0/false disables it.
  $raw = $env:FREDO_PG_KEYCHAIN_DISABLED
  if ([string]::IsNullOrWhiteSpace($raw)) { return $false }
  $v = $raw.Trim()
  if ($v -eq '0' -or $v -ieq 'false') { return $false }
  return $true
}

function Read-PgPasswordFile {
  # The first non-blank line of `$Path`; $null when unset/unreadable/empty.
  param([string]$Path)
  if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
  try {
    foreach ($line in Get-Content -LiteralPath $Path) {
      if ($line -and $line.Trim() -ne '') { return $line.Trim() }
    }
  } catch {
    return $null
  }
  return $null
}

function Read-PgPostmasterPidPort {
  <#
    The REAL port of a running embedded cluster, read from
    `<env-root>/postgres/postmaster.pid`. PostgreSQL writes that file with one
    field per line: line 1 = the postmaster PID, line 4 = the bound port. It is
    the authority when `manifest.ports.pg` reads 0 (G-307) -- the manifest is
    written by the launcher, this file by the server itself.

    Returns the port as an int, or 0 when the file is absent / short / unparseable.
  #>
  param([string]$EnvRoot)

  if ([string]::IsNullOrWhiteSpace($EnvRoot)) { return 0 }
  $pidFile = Join-Path $EnvRoot 'postgres\postmaster.pid'
  if (-not (Test-Path -LiteralPath $pidFile -PathType Leaf)) {
    $pidFile = Join-Path $EnvRoot 'postgres/postmaster.pid'
    if (-not (Test-Path -LiteralPath $pidFile -PathType Leaf)) { return 0 }
  }
  try {
    $lines = @(Get-Content -LiteralPath $pidFile)
  } catch {
    return 0
  }
  if ($lines.Count -lt 4) { return 0 }
  $raw = "$($lines[3])".Trim()
  if ($raw -notmatch '^\d+$') { return 0 }
  $port = [int]$raw
  if ($port -lt 1 -or $port -gt 65535) { return 0 }
  return $port
}

function Resolve-PgPortCore {
  <#
    The PURE port precedence rule, testable without a live cluster:
    explicit -PgPort -> the manifest's ports.pg -> postmaster.pid line 4 -> 0.
    0 means UNRESOLVED (the caller must refuse, never guess -- G-307).
  #>
  param(
    [int]$ExplicitPort = 0,
    [int]$ManifestPort = 0,
    [int]$PidFilePort = 0
  )
  if ($ExplicitPort -gt 0) { return [pscustomobject]@{ Port = $ExplicitPort; Source = 'explicit' } }
  if ($ManifestPort -gt 0) { return [pscustomobject]@{ Port = $ManifestPort; Source = 'manifest' } }
  if ($PidFilePort -gt 0)  { return [pscustomobject]@{ Port = $PidFilePort;  Source = 'postmaster.pid' } }
  return [pscustomobject]@{ Port = 0; Source = 'unresolved' }
}

function Resolve-PgPort {
  <#
    Resolve the cluster's port for a read helper. `-Manifest`'s own directory is
    the env root, so a stale `ports.pg: 0` is repaired from the server-written
    `postmaster.pid` with no second argument (the G-307 hand-roll this replaces).

    Returns a PSCustomObject: Port, Source (explicit|manifest|postmaster.pid|unresolved), EnvRoot.
  #>
  param(
    [int]$ExplicitPort = 0,
    [int]$ManifestPort = 0,
    [string]$Manifest = '',
    [string]$EnvRoot = ''
  )

  if ([string]::IsNullOrWhiteSpace($EnvRoot) -and -not [string]::IsNullOrWhiteSpace($Manifest)) {
    try { $EnvRoot = Split-Path -Parent (Resolve-Path -LiteralPath $Manifest).Path } catch { $EnvRoot = '' }
  }
  $pidFilePort = Read-PgPostmasterPidPort -EnvRoot $EnvRoot
  $core = Resolve-PgPortCore -ExplicitPort $ExplicitPort -ManifestPort $ManifestPort -PidFilePort $pidFilePort
  return [pscustomobject]@{ Port = $core.Port; Source = $core.Source; EnvRoot = $EnvRoot }
}

function Test-PgWindowsHost {
  # PS 5.1 has no $IsWindows (a PS Core-only automatic); $env:OS is the portable
  # signal, with $IsWindows consulted only when it exists.
  if ($env:OS -eq 'Windows_NT') { return $true }
  return ($IsWindows -eq $true)
}

function Read-PgKeychainPassword {
  # The keychain-held loopback password, or $null. Never throws, never prints.
  param([string]$TargetName = '')

  if (Test-PgKeychainDisabled) { return $null }
  if (-not (Test-PgWindowsHost)) { return $null }

  if ([string]::IsNullOrWhiteSpace($TargetName)) { $TargetName = Get-PgKeyringTargetName }

  try {
    if (-not ('FredoPgKeychain' -as [type])) {
      Add-Type -TypeDefinition $script:PgKeychainSource -ErrorAction Stop
    }
    $secret = [FredoPgKeychain]::Read($TargetName)
    $script:LastKeychainError = [FredoPgKeychain]::LastError
    return $secret
  } catch {
    # Add-Type unavailable (or the type refused): the keychain is unreachable.
    return $null
  }
}

function Resolve-PgPasswordCore {
  <#
    The PURE precedence rule, so it is testable without a keychain or a file:
    explicit -> file -> keychain -> fallback. Blank/whitespace values are ABSENT.
  #>
  param(
    [string]$Explicit,
    [string]$FilePassword,
    [string]$KeychainPassword,
    [string]$Fallback = $script:PgFallbackPassword
  )

  function Test-Present([string]$v) { return (-not [string]::IsNullOrWhiteSpace($v)) }

  if (Test-Present $Explicit)        { return [pscustomobject]@{ Value = $Explicit;        Source = 'explicit' } }
  if (Test-Present $FilePassword)    { return [pscustomobject]@{ Value = $FilePassword;    Source = 'password-file' } }
  if (Test-Present $KeychainPassword){ return [pscustomobject]@{ Value = $KeychainPassword; Source = 'keychain' } }
  return [pscustomobject]@{ Value = $Fallback; Source = 'fallback' }
}

function Resolve-PgPassword {
  <#
    Resolve the loopback password for a read helper.

    Returns a PSCustomObject:
      Value          the secret (call it, do not print it)
      Source         explicit | password-file | keychain | fallback
      KeychainError  the Win32 error code of the keychain read (0 = none/found)
      Target         the keychain target name that was addressed (never a secret)

    The caller sets `$env:PGPASSWORD` from `Value` and echoes ONLY `Source` (and,
    when `KeychainError` is non-zero, that code) -- never `Value`.
  #>
  param(
    [string]$Explicit,
    [string]$PasswordFile = $env:FREDO_PG_PASSWORD_FILE,
    [switch]$SkipKeychain
  )

  $filePassword = Read-PgPasswordFile -Path $PasswordFile
  $keychainPassword = $null
  $script:LastKeychainError = 0
  if (-not $SkipKeychain) {
    $keychainPassword = Read-PgKeychainPassword
  }

  $core = Resolve-PgPasswordCore -Explicit $Explicit -FilePassword $filePassword -KeychainPassword $keychainPassword -Fallback $script:PgFallbackPassword
  return [pscustomobject]@{
    Value         = $core.Value
    Source        = $core.Source
    KeychainError = $script:LastKeychainError
    Target        = Get-PgKeyringTargetName
  }
}

function Invoke-PgCredentialSelfTest {
  <#
    Hermetic controls over the instrument: precedence order, keychain-before-
    fallback, the secret never printed, the real P/Invoke driven in its absent
    case, and the documented fallback constant. Prints only labels and codes.
  #>
  $failures = @()
  $controls = 0
  $sentinel = 'pg-selftest-sentinel-3f9a'
  $absentTarget = 'fredo.pgcredential.selftest.nonexistent'

  # 1-5: the precedence ladder, one control per rung.
  $controls++
  $r = Resolve-PgPasswordCore -Explicit 'e' -FilePassword 'f' -KeychainPassword 'k'
  if ($r.Source -ne 'explicit' -or $r.Value -ne 'e') { $failures += "explicit did not win: source=$($r.Source)" }
  $controls++
  $r = Resolve-PgPasswordCore -Explicit '' -FilePassword 'f' -KeychainPassword 'k'
  if ($r.Source -ne 'password-file' -or $r.Value -ne 'f') { $failures += "password-file did not beat keychain: source=$($r.Source)" }
  $controls++
  $r = Resolve-PgPasswordCore -Explicit '  ' -FilePassword '' -KeychainPassword 'k'
  if ($r.Source -ne 'keychain' -or $r.Value -ne 'k') { $failures += "keychain did not beat fallback: source=$($r.Source)" }
  $controls++
  $r = Resolve-PgPasswordCore -Explicit '' -FilePassword '' -KeychainPassword ''
  if ($r.Source -ne 'fallback') { $failures += "fallback is not last: source=$($r.Source)" }
  $controls++
  if ($r.Value -ne 'fredo-loopback-fallback') { $failures += 'the fallback constant moved' }

  # 6: the shipped order is keychain-then-fallback (a source pin on the wrapper).
  $controls++
  $selfPath = $script:PgCredentialModulePath
  if ([string]::IsNullOrWhiteSpace($selfPath)) {
    $failures += 'the module could not name its own source for the order pin'
  } else {
    try {
      $src = Get-Content -LiteralPath $selfPath -Raw
      $iKeychain = $src.IndexOf('-KeychainPassword $keychainPassword')
      $iFallback = $src.IndexOf('-Fallback $script:PgFallbackPassword')
      if ($iKeychain -lt 0 -or $iFallback -lt 0) {
        $failures += 'the wrapper no longer names both the keychain rung and the fallback rung'
      } elseif ($iKeychain -gt $iFallback) {
        $failures += 'the keychain rung is ordered AFTER the fallback rung'
      }
    } catch {
      $failures += "could not read own source for the order pin: $($_.Exception.Message)"
    }
  }

  # 7: the real P/Invoke, driven in its ABSENT case. Assert the instrument COMPILED
  #    (a swallowed Add-Type failure would make this control vacuous) and that the
  #    absent target is NAMED by its platform code, not silently empty.
  $controls++
  $captured = ''
  try {
    $captured = (& {
      $v = Read-PgKeychainPassword -TargetName $absentTarget
      "TYPE=$(('FredoPgKeychain' -as [type]) -ne $null) NULL=$($null -eq $v) ERR=$($script:LastKeychainError)"
    } 2>&1 | Out-String)
  } catch {
    $failures += "Read-PgKeychainPassword threw on an absent target: $($_.Exception.Message)"
  }
  if ($captured -notmatch 'TYPE=True') {
    $failures += "the keychain P/Invoke did not compile (Add-Type failed) - the read rung is not an instrument: $captured"
  }
  if ($captured -notmatch 'NULL=True') { $failures += "an absent keychain target did not read as null: $captured" }
  if (Test-PgKeychainDisabled) {
    # The product seam is armed in this process: the read MUST short-circuit.
    if ($captured -notmatch 'ERR=0') { $failures += "a disabled keychain must short-circuit (no code): $captured" }
  } elseif (Test-PgWindowsHost) {
    if ($captured -notmatch 'ERR=1168') {
      $failures += "an absent keychain target was not NAMED by its platform code (expected 1168 ERROR_NOT_FOUND): $captured"
    }
  } else {
    if ($captured -notmatch 'ERR=0') {
      $failures += "a non-Windows host must short-circuit the keychain read (no code): $captured"
    }
  }

  # 8: the SECRET is never printed -- a sentinel resolved through the wrapper must
  #    not appear in the captured output (only the source label may).
  $controls++
  $leak = ''
  try {
    $leak = (& { $res = Resolve-PgPassword -Explicit $sentinel -SkipKeychain; "PG_PASSWORD_SOURCE=$($res.Source)" } 2>&1 | Out-String)
  } catch {
    $failures += "Resolve-PgPassword threw: $($_.Exception.Message)"
  }
  if ($leak.IndexOf($sentinel, [System.StringComparison]::Ordinal) -ge 0) {
    $failures += 'the resolved secret appeared in the resolver output (it must never be printed)'
  }
  if ($leak -notmatch 'PG_PASSWORD_SOURCE=explicit') { $failures += "the source label was not emitted: $leak" }

  # 9: with no explicit/file rung and the keychain skipped, the resolution falls
  #    to the documented fallback -- and the addressed target is the keyring
  #    crate's '<account>.<service>' spelling (the live secret is never read here).
  $controls++
  $probe = Resolve-PgPassword -Explicit '' -PasswordFile '' -SkipKeychain
  if ($probe.Source -ne 'fallback') {
    $failures += "a keychain-skipped resolution with no explicit/file rung must fall back, got: $($probe.Source)"
  }
  if ($probe.Target -ne 'loopback:password.fredo.postgres') {
    $failures += "the keychain target name is not the keyring crate's '<account>.<service>': $($probe.Target)"
  }

  # 10-12: the PORT ladder -- explicit beats manifest beats postmaster.pid, and
  #        nothing resolves to 0 (refuse, never guess -- G-307).
  $controls++
  $p = Resolve-PgPortCore -ExplicitPort 60000 -ManifestPort 60001 -PidFilePort 60002
  if ($p.Port -ne 60000 -or $p.Source -ne 'explicit') { $failures += "port: explicit did not win ($($p.Source)/$($p.Port))" }
  $controls++
  $p = Resolve-PgPortCore -ExplicitPort 0 -ManifestPort 60001 -PidFilePort 60002
  if ($p.Port -ne 60001 -or $p.Source -ne 'manifest') { $failures += "port: manifest did not beat postmaster.pid ($($p.Source)/$($p.Port))" }
  $controls++
  $p = Resolve-PgPortCore -ExplicitPort 0 -ManifestPort 0 -PidFilePort 60002
  if ($p.Port -ne 60002 -or $p.Source -ne 'postmaster.pid') { $failures += "port: postmaster.pid rung is not reachable ($($p.Source)/$($p.Port))" }
  $controls++
  $p = Resolve-PgPortCore -ExplicitPort 0 -ManifestPort 0 -PidFilePort 0
  if ($p.Port -ne 0 -or $p.Source -ne 'unresolved') { $failures += "port: an unresolved ladder must read 0/unresolved ($($p.Source)/$($p.Port))" }

  # 13: postmaster.pid line 4 is the authority -- drive the REAL reader against a
  #     scratch env root in both directions (a real port file, and the short-file
  #     control that must read 0 rather than a line-1 PID).
  $controls++
  $scratch = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-pgcred-" + [Guid]::NewGuid().ToString('N'))
  try {
    New-Item -ItemType Directory -Path (Join-Path $scratch 'postgres') -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $scratch 'postgres\postmaster.pid'), "4242`nC:`\data`n1700000000`n61555`nready`n", (New-Object System.Text.UTF8Encoding($false)))
    $got = Read-PgPostmasterPidPort -EnvRoot $scratch
    if ($got -ne 61555) { $failures += "postmaster.pid line 4 did not read as the port (got $got, expected 61555)" }
    # CONTROL: the same file truncated before line 4 must read 0, never the PID.
    [System.IO.File]::WriteAllText((Join-Path $scratch 'postgres\postmaster.pid'), "4242`nC:`\data`n1700000000`n", (New-Object System.Text.UTF8Encoding($false)))
    $short = Read-PgPostmasterPidPort -EnvRoot $scratch
    if ($short -ne 0) { $failures += "a postmaster.pid short of line 4 must read 0, got $short" }
  } catch {
    $failures += "postmaster.pid reader threw: $($_.Exception.Message)"
  } finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
  }

  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Output "SELFTEST FAIL: $f" }
    Write-Output 'SELFTEST: FAIL'
    return
  }
  Write-Output ("SELFTEST: PASS ({0} controls: precedence ladder, keychain-before-fallback, absent-target P/Invoke, secret never printed, target name, port ladder, postmaster.pid line 4)" -f $controls)
}

Export-ModuleMember -Function @(
  'Get-PgKeyringTargetName',
  'Test-PgKeychainDisabled',
  'Test-PgWindowsHost',
  'Read-PgPasswordFile',
  'Read-PgKeychainPassword',
  'Read-PgPostmasterPidPort',
  'Resolve-PgPasswordCore',
  'Resolve-PgPassword',
  'Resolve-PgPortCore',
  'Resolve-PgPort',
  'Invoke-PgCredentialSelfTest'
)
