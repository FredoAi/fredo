<#
  check-ports-seam.ps1 - committed seam guard (spec #3200, AC3/AC4/SM-1/SM-2)

  Proves the two properties the ports refactor exists to hold, over the machine
  SOURCE TREE (Spec #3202 moved the machine into `.opencode/scripts/pipeline/src`,
  one module per concern, behind the `pipeline-state.rs` shim):

    AC4 - the mock is an IMPLEMENTATION, not a branch.  The simulated-world
          predicate appears only under `src/adapters/mock/**` plus the three NAMED
          SURVIVORS the spec's forbidden-changes list protects
          (`guard_worktree_simulation`, `is_hex_sha`, `main`'s mock-verb gate).
          The set is asserted, not a bare zero: a bare zero is satisfied by
          DELETING the mock, which is the forbidden world.

    AC4'S SECOND LEG (F-20) is asserted too, and it is a separate assertion
    because the survivor set cannot carry it: the mock must be REACHABLE AS A
    TRAIT IMPLEMENTATION.  All three impls must exist under `src/adapters/mock/**`
    (`impl GithubApi for MockGithubApi`, `impl Git for MockGit`,
    `impl Workspace for MockWorkspace`), that module must be non-empty, and
    `fn select()` must live there and TAKE A REFERENCE to each of the three mock
    types.  Measured gap this closes:
    deleting `impl GithubApi for MockGithubApi` left the survivor-only guard at
    UNACCOUNTED 0 / SM-2 0 / exit 0 - a forbidden delete-the-mock world passing.

    SM-2 - no raw process spawn escapes the adapters.  Every `Command::new(`
          and every `.spawn()` in the tree sits under `src/adapters/**`, so no
          phase decision can reach an undeclared `gh`/`git` call.

  SCOPING IS BY LAYOUT (Spec #3202).  The DEFAULT target is the crate tree
  `.opencode/scripts/pipeline/src`, so the BARE run - what CI executes and what the
  harness's `plain` case runs - measures the real machine.  In tree mode a hit is
  classified by the file it sits in (`src/adapters/**` for SM-2,
  `src/adapters/mock/**` for the world predicate and the reachability leg).
  `-Target <file>` keeps the pre-#3202 SINGLE-FILE mode verbatim: the adapter
  modules are located by their DECLARATION lines and matched by brace depth, which
  is what the seven `-SelfTest` controls still exercise.  A tree with ZERO source
  files exits 2 (could not run), never 0 - an empty scan is not a clean bill.

  THE TOKENS ARE CONSTRUCTED AT RUN TIME from character codes.  This script is
  itself a greppable artifact: spelled literally it would be the first hit of its
  own absence guard (G-431), and the suite that documents what is forbidden
  necessarily names it.  Construction keeps the guard from counting its own
  evidence while leaving the predicate byte-exact.

  TEXT MODE: RAW.  These are SOURCE predicates (which tokens occur in a file),
  not a prose-retirement sweep, so comments count - a banned construct named in a
  comment is still a place a later reader will copy it from.  There is no
  comment-stripping pass, by design (G-419 governs a symbolic purity ban; this is
  a raw source scan and says so).

  STRUCTURAL SCOPING, not line arithmetic: in FILE mode the script locates the two
  adapter modules by their DECLARATION lines and matches every closing brace depth
  from there, so a hit's classification follows the brace structure rather than a
  hardcoded line range.  A file whose braces do not balance is reported and
  exits 2 - a permissive fallback would turn a broken guard into a green one
  (G-468).  TREE mode (the default) needs no brace walk for classification: the
  FILE PATH is the structure, so one concern per file is what makes the reading
  follow the layout.

  CALLER CONTRACT for `-Ac3Trace`: it runs a caller-named child command (the ONE
  place a command string is handed in) and is NOT a general runner. The command is
  written verbatim into a temp .ps1 and run as a bounded child through
  `detach-process.psm1` - the same shape `.opencode/scripts/run-exitcode.ps1`
  already sanctions. Nothing is evaluated in THIS process (`Invoke-Expression`
  appears nowhere in this guard).

  USAGE
    powershell -File .opencode/scripts/check-ports-seam.ps1
        Scans the crate TREE (`.opencode/scripts/pipeline/src`) by default.
        Exit 0 = both properties hold; prints the counts and every surviving hit.
        Exit 1 = a property is violated (the offending hits are named).
        Exit 2 = the guard could not run (target missing, zero source files,
                 unbalanced braces in a file-mode target).

    -Target <path>  a DIRECTORY scans that tree (layout-scoped); a FILE keeps the
                    pre-#3202 single-file brace-scoped mode (the -SelfTest fixtures).

    ARGUMENT CONTRACT (every mode). The guard OWNS these exit codes; it never lets
    the host decide. An invocation it does not understand is exit 2 - "could not
    run" - and the offender is NAMED:
      * an argument it did not BIND is refused,
            ERROR: unrecognised argument(s): -BOGUSFLAG                    -> exit 2
      * a DECLARED argument the SELECTED MODE will not read is refused, naming
        the argument and the mode that WOULD read it,
            ERROR: -Child is not read by the plain seam scan (no mode flag)
                   - it is read only by -Ac3Trace                          -> exit 2
        (the caller's terminal wraps that one line; the guard prints it as one)
    The declared set, and the ONE mode that reads each argument:
      -SelfTest / -CiPatch / -Ac3Trace
                          the mode selectors, one per invocation (-SelfTest WITH
                          -CiPatch is the sanctioned pair: the staged-patch
                          controls)
      -Target <path>      the file to scan      -> the plain seam scan (no mode flag)
      -Child "<command>"  the command to trace  -> -Ac3Trace
      -PendingPath <path> the staged workflow   -> -CiPatch (without -SelfTest)
      -TimeoutSecs <n>    the child's bound     -> -Ac3Trace (default 900)
    Nothing is defaulted and nothing is ignored: a silently-ignored argument is a
    green that names no measurement. Measured defect this closes: `-Arm`,
    `-BOGUSFLAG` and a `-Child "<cmd>"` without `-Ac3Trace` each ran the plain scan
    on this script and exited 0. Do NOT convert the param block to
    [CmdletBinding()] as the repair: an unbound argument then terminates with exit
    1, which this contract reads as "a property is violated", so a broken
    INVOCATION would be reported as a broken TREE.

        WHAT A RUNNER SHOULD SEE on the shipped tree (the shape, not the counts):
          Adapter modules located: adapters, mock_adapters
          AC4  mock-predicate sites outside the adapters: N
               - named survivors   : 3 (expected 3)
               - UNACCOUNTED       : 0 (expected 0)
          SM-2 raw spawn sites outside the adapters: 0 (expected 0)
          MOCK REACHABILITY: OK
               - trait impls in mod mock_adapters : 3/3 (...)
               - reached by select()             : 3/3 (...)
               - fn select at line               : N
          PORTS SEAM: OK - the mock is an adapter, is reachable as a trait
                      implementation, and no raw spawn escapes the seam
        exit 0.

    powershell -File .opencode/scripts/check-ports-seam.ps1 -SelfTest
        Runs SEVEN controls in one invocation, printing one line each:
          1. RED   - a planted predicate OUTSIDE the adapter modules is caught.
          2. GREEN - the planted survivor set is accepted (non-vacuity: the
             control asserting a zero would fail here, proving the named-set
             reading is what makes AC4 true).
          3. RED   - a planted raw spawn outside the adapters is caught.
          4. RED   - a DELETED mock trait implementation (`impl GithubApi for
             MockGithubApi` renamed away) is caught by the F-20 leg.
          5. RED   - a `fn select` whose mock arm names only the real adapters is
             caught (an impl that exists but is not selected cannot read green).
          6. GREEN - the pristine three-impl fixture is ACCEPTED (the non-vacuity
             close for controls 4/5: a leg that always reddens proves nothing).
          7. CONTRACT - the ARGUMENT CONTRACT, across a process boundary. Controls
              1-6 all exercise the SCANNER and none exercises the argument block.
              This script is re-invoked as a child process twice and BOTH ends are
              asserted: an unrecognised switch (`-BOGUSFLAG`) must exit 2 (could not
              run), and a PLAIN `-Target` scan of a PRISTINE temp copy of the fixture
              must still exit 0 (so the red end cannot pass by making every invocation
              red, and the contract cannot pass by over-refusing a legitimate
              argument - `-Target` is a plain-mode argument and must be ACCEPTED).
              HERMETIC BY DESIGN: every control, this one included, runs on a
              fixture. `-SelfTest` therefore speaks ONLY about the INSTRUMENT - exit
              1 means a control is broken, NEVER that `pipeline-state.rs` is. The BARE
              run is the one that speaks about the tree (CI runs both, as separate
              steps).
        Exit 0 = all controls passed; 1 = a control failed.

        WHAT A RUNNER SHOULD SEE (verbatim: the banner, one line per control, then
        the verdict):
          === check-ports-seam : SelfTest ===
            CONTROL 1 (RED)  : an unaccounted mock-predicate outside the adapters IS caught - PASS
            CONTROL 2 (GREEN): exactly the 3 named survivors are accepted (a bare zero would FAIL here) - PASS
            CONTROL 3 (RED)  : a raw spawn outside the adapters IS caught (both forms) - PASS
            CONTROL 4 (RED)  : a DELETED mock GithubApi impl IS caught (the delete-the-mock world no longer passes) - PASS
            CONTROL 5 (RED)  : a select() mock arm naming only the real adapters IS caught (all 3 impls present, all 3 unselected) - PASS
            CONTROL 6 (GREEN): the pristine 3-impl fixture is ACCEPTED (impls 3/3, selected 3/3) - PASS
            CONTROL 7 (CONTRACT): an unrecognised switch exits 2 and a plain -Target scan of a pristine copy still exits 0 - PASS
          SELFTEST: PASS (all seven controls passed)
        exit 0. A `FAIL` line names the counts it read (`ok=`, `impls=`, `selected=`,
        or the two child exit codes) so a red is diagnosable from the output alone.

    powershell -File .opencode/scripts/check-ports-seam.ps1 -CiPatch [-PendingPath <p>]
        The mechanical existence + applicability receipt for the staged CI change
        (ST-5d). It never writes and never applies the patch.
          - locates `.opencode/skills/pipeline-state/validate-yml-pending-3200.yml`
            (default) and the shipped `.github/workflows/validate.yml`;
          - ABSENCE of the pending file is exit 2 NAMING the path (never a skip);
          - rebuilds the expected text from the SHIPPED workflow by inserting the
            six lines of the three coupled edits at CONTENT anchors and compares
            it to the pending file EOL-insensitively;
          - runs the F-23(c) predicate in BOTH directions: 4/4 on the pending
            text and 0/4 on the shipped text (the reddening control - a predicate
            reading 4/4 on both texts tests nothing);
          - runs the doc-claim invariant in both directions against
            `.opencode/skills/pipeline-state/SKILL.md`.
        Exit 0 = PASS; 1 = a check failed; 2 = a subject file is missing, or the
        invocation was refused (see ARGUMENT CONTRACT).

        WHAT A RUNNER SHOULD SEE once the patch is APPLIED (this tree - the shipped
        workflow itself is 4/4, so NO rebuild is attempted):
          PENDING : <path> sha256=<hex>   (or "(none - already applied ...)")
          SHIPPED : <path>
          EXACT MATCH vs shipped validate.yml + 3 coupled edits: NO-OP (already applied - the shipped workflow itself is 4/4)
          F-23(c) on PENDING : 4/4 pending
          F-23(c) on SHIPPED : 4/4 shipped (applied: this text IS the patched text; the reddening control is the in-memory fixture pair)
          DOC CLAIM: wired (matches the workflow)
          CI PATCH: PASS
        exit 0, for `-CiPatch` AND `-CiPatch -PendingPath <staged>`: the staged file
        is a redundant artefact to delete, and the mode says so instead of inventing a
        "the workflow moved" claim. (Measured 2026-11-30: a wrapped line array in the
        F-23 reader made all four facts read false on this exact tree, and every run
        exited 2. The reader is now normalised once, in `Get-LineList`.)

        `-CiPatch -SelfTest` runs FIVE in-memory controls over the predicates, the
        READER that feeds them and the BRANCH decisions the mode takes - no file on
        disk is required:
          1. 4/4 on a correctly patched text AND 0/4 on the shipped text;
          2. one filter entry removed reads 3/4, not 4/4;
          3. a doc claiming CI-wired against an unwired workflow is caught, while the
             pending / negated-pending / wired forms are accepted;
          4. the READER returns the LINES it means, in both directions (element shape,
             not just a count) - the control the measured defect needed;
          5. all three branch decisions: APPLIED (4/4), PENDING (0/4 and still
             rebuilds), ERROR (an insert anchor lost => the rebuild is $null), plus a
             comment-bearing text still rebuilding.
        Ends `CIPATCH SELFTEST: PASS (all five staged-patch controls passed)`.

        WHAT A RUNNER SHOULD SEE while the patch is PENDING:
          PENDING : <path> sha256=<hex>
          SHIPPED : <path>
          EXACT MATCH vs shipped validate.yml + 3 coupled edits: OK (N lines, 6 inserted)
          F-23(c) on PENDING : 4/4 pending
                 (four `ok` lines, one per fact)
          F-23(c) on SHIPPED : 0/4 shipped (reddening control)
          DOC CLAIM: pending (matches the workflow)
          CI PATCH: PASS
        exit 0. If the staged file is ABSENT while the shipped workflow is not
        already patched: `ERROR: the staged workflow is ABSENT: <path>` and exit 2 -
        absence is a FAILURE, never a skip.

    powershell -File .opencode/scripts/check-ports-seam.ps1 -Ac3Trace -Child "<command>"
        The AC3 instrument (ST-5a), restated to a `GIT_TRACE2_EVENT` receipt.
        WHY TRACE2 AND NOT `GIT_TRACE`: measured on this round's own log
        (`.opencode/tmp/3200/ac3-gittrace.log:2,4`), plain `GIT_TRACE`'s builtin
        line records the POST-OPTION argv, so `git rev-parse --show-toplevel` and
        `git -C <path> rev-parse --show-toplevel` read IDENTICALLY. Counting
        `rev-parse`+`show-toplevel` under `GIT_TRACE` therefore attributes every
        worktree identity probe to root resolution and FALSE-REDS every worktree
        action. Trace2's `start` event carries the full `argv` array.
        For the child it prints `ROOT-RESOLUTION SPAWNS: n`, `IDENTITY-PROBE
        SPAWNS: n`, `OTHER GIT PROCS: n` and the classified argv lines.
          - a trace file that was NEVER CREATED is NOT A PASS: the mode exits 2
            and says the instrument observed no git spawn at all. Exit 2 here means
            COULD NOT MEASURE, never "a property was violated" - a run of an action
            that spawns no git at all produces exactly this reading, and the honest
            report is "not measured", not a 0 presented as a bounded pass. (The
            non-vacuity control below proves the instrument itself works, so this
            can never be a silently-broken probe.)
          - non-vacuity: a two-call control must read 2, or the instrument is
            vacuous and the mode exits 2;
          - the classification control is the discriminative half: one bare
            `git rev-parse --show-toplevel` must classify root-resolution and one
            `git -C <path> rev-parse --show-toplevel` must classify
            identity-probe. If trace2's argv also drops `-C` on this host, the
            mode prints `CLASSIFICATION LIMIT`, reports the COMBINED count with
            the bound, and exits 2 - it never prints a conflated number as AC3's
            reading.
        Exit 0 = ROOT-RESOLUTION SPAWNS in {0,1} and the controls hold;
             1 = the bound is violated;
             2 = the instrument could not measure (no trace, vacuous control,
                 classification limit, missing -Child), or the invocation was
                 refused (see ARGUMENT CONTRACT).
        STATE LIMIT (recorded, not hidden): a trace2 receipt observes `git`
        spawns only - not other processes - and a child that cleared the trace
        variables from its environment would escape it (no such path exists here:
        `Command::new` inherits the environment).

        WHAT A RUNNER SHOULD SEE:
          CONTROL: 2 deliberate calls -> 2 (expected 2)
          CLASSIFICATION CONTROL: bare -> root-resolution, -C <path> -> identity-probe (the split is REAL)
          CHILD EXIT: 0
          TRACE FILE: created (N git start event(s))
          ROOT-RESOLUTION SPAWNS: 0   (or 1)
          IDENTITY-PROBE SPAWNS: 0 (NOT counted as root resolution)
          OTHER GIT PROCS: N
          CLASSIFIED ARGV (measured leg):
                 root-resolution  git rev-parse --show-toplevel
                 ...
          AC3: PASS - root-resolution spawns N <= 1 (bound: {0,1}); the worktree
                      identity probe was NOT counted
        exit 0. The two FAILING readings are distinct and both exit 2:
        `TRACE FILE: NOT CREATED` (no git wrote a trace - NOT MEASURED, not a
        pass) and `CLASSIFICATION LIMIT` (trace2 argv could not carry the `-C`
        split on this host - the counts are then reported as a COMBINED number and
        are explicitly NOT AC3's reading).
#>

param(
    # A bare POSITIONAL token is not part of this guard's interface: every argument
    # it reads is NAMED. Declared FIRST so a positional is bound here and refused by
    # the contract below, instead of binding to the first switch and dying as a
    # conversion error (exit 1 = "a property is violated" - the misreport this
    # repair exists to remove).
    [string[]]$Rest = @(),
    [switch]$SelfTest,
    [switch]$CiPatch,
    [switch]$Ac3Trace,
    [string]$Target = '',
    [string]$PendingPath = '',
    [string]$Child = '',
    # A STRING, parsed by the contract below. `[int]` would leave "was it supplied?"
    # unanswerable without $PSBoundParameters (absent in a simple param block), and a
    # non-numeric value would terminate as a BINDER error (exit 1) rather than as
    # exit 2 = could not run.
    [string]$TimeoutSecs = ''
)

$ErrorActionPreference = 'Stop'

# == Argument contract: OWN the exit code ======================================
#
# The USAGE above reads exit 2 as "the guard could not run". Three invocation
# shapes used to break that promise by exiting 0 while measuring nothing, all
# measured on the shipped script (2026-11-29):
#
#   check-ports-seam.ps1 -Arm             -> exit 0   (no such flag)
#   check-ports-seam.ps1 -BOGUSFLAG       -> exit 0   (no such flag)
#   check-ports-seam.ps1 -Child "<cmd>"   -> exit 0   (the -Ac3Trace mode was not
#                                                      selected, so nothing on that
#                                                      run named an AC3 reading)
#
# CAUSE: the param block above is a SIMPLE one. It binds what it declares and parks
# everything else in the unread `$args`, leaving every declared switch $false - so
# the script ran its PLAIN scan and reported the clean tree. A tester following
# retired suite text then recorded a green on AC3 without measuring AC3.
#
# WHY NOT [CmdletBinding()]: an unbound argument would become a BINDER exception
# whose process exit is 1 - and 1 means "a property is violated" here, so a broken
# INVOCATION would be indistinguishable from a broken TREE. Same defect family,
# misreported in the other direction. This catch-all owns the exit code instead.

# The path of THIS file, captured once: the seventh -SelfTest control runs a CHILD
# copy of this script, and a copy must test the copy that is running (never a
# hardcoded repo path).
$SelfPath = $PSCommandPath
if ([string]::IsNullOrWhiteSpace($SelfPath)) { $SelfPath = $MyInvocation.MyCommand.Path }

# (A) Refuse an argument this script DID NOT BIND.
$unbound = @()
foreach ($a in $args) { $unbound += [string]$a }
foreach ($a in $Rest) { $unbound += [string]$a }
if ($unbound.Count -gt 0) {
    Write-Output ('ERROR: unrecognised argument(s): ' + ($unbound -join ', '))
    Write-Output '       this guard binds only -SelfTest, -CiPatch, -Ac3Trace, -Target <path>,'
    Write-Output '       -PendingPath <path>, -Child "<command>", -TimeoutSecs <n>'
    Write-Output '       an invocation the guard cannot interpret exits 2 (could not run), never 0'
    exit 2
}

# ONE mode per invocation. `-SelfTest` alongside `-CiPatch` is the sanctioned
# exception (it runs the staged-patch controls); any other pairing is ambiguous and
# is refused rather than silently resolved to whichever `if` came first.
$modeCount = 0
if ($SelfTest -and -not $CiPatch) { $modeCount++ }
if ($CiPatch) { $modeCount++ }
if ($Ac3Trace) { $modeCount++ }
if ($modeCount -gt 1) {
    Write-Output 'ERROR: -CiPatch / -Ac3Trace / -SelfTest are separate instruments - run one per invocation'
    exit 2
}

# (B) Refuse a DECLARED argument the SELECTED MODE will not read. Measured on the
# shipped script: `-Child "<cmd>"` without `-Ac3Trace` ran the bare seam scan and
# exited 0 - a green that names no AC3 measurement; `-Target` under `-SelfTest` and
# `-PendingPath` off `-CiPatch` read the same way. An argument this invocation will
# not read is an ERROR (exit 2, naming it and the mode that WOULD read it), not a
# default. A silently-ignored argument is a green that names no measurement.
$modeLabel = 'the plain seam scan (no mode flag)'
if ($SelfTest -and $CiPatch) { $modeLabel = '-CiPatch -SelfTest' }
elseif ($CiPatch) { $modeLabel = '-CiPatch' }
elseif ($Ac3Trace) { $modeLabel = '-Ac3Trace' }
elseif ($SelfTest) { $modeLabel = '-SelfTest' }

$readsTarget  = (-not $SelfTest) -and (-not $CiPatch) -and (-not $Ac3Trace)
$readsChild   = $Ac3Trace
$readsPending = ($CiPatch -and -not $SelfTest)
$readsTimeout = $Ac3Trace

$argRules = @(
    @{ Name = '-Target';      Reader = 'the plain seam scan (no mode flag)'; Supplied = (-not [string]::IsNullOrWhiteSpace($Target));      Read = $readsTarget },
    @{ Name = '-Child';       Reader = '-Ac3Trace';                        Supplied = (-not [string]::IsNullOrWhiteSpace($Child));       Read = $readsChild },
    @{ Name = '-PendingPath'; Reader = '-CiPatch (without -SelfTest)';     Supplied = (-not [string]::IsNullOrWhiteSpace($PendingPath)); Read = $readsPending },
    @{ Name = '-TimeoutSecs'; Reader = '-Ac3Trace';                        Supplied = (-not [string]::IsNullOrWhiteSpace($TimeoutSecs)); Read = $readsTimeout }
)
$unread = @($argRules | Where-Object { $_.Supplied -and (-not $_.Read) })
if ($unread.Count -gt 0) {
    foreach ($u in $unread) {
        Write-Output ('ERROR: ' + $u.Name + ' is not read by ' + $modeLabel + ' - it is read only by ' + $u.Reader)
    }
    Write-Output '       an argument this invocation will not read is an error (exit 2), not a default'
    exit 2
}

# The child bound, parsed HERE so a non-numeric value is exit 2 (could not run)
# rather than a binder exception (exit 1 = "a property is violated"). The default is
# the mode's documented 900 s.
$effectiveTimeout = 900
if (-not [string]::IsNullOrWhiteSpace($TimeoutSecs)) {
    $parsedTimeout = 0
    if (-not [int]::TryParse($TimeoutSecs, [ref]$parsedTimeout)) {
        Write-Output ('ERROR: -TimeoutSecs is not an integer: ' + $TimeoutSecs)
        exit 2
    }
    $effectiveTimeout = $parsedTimeout
}

if ([string]::IsNullOrWhiteSpace($Target)) {
    # DEFAULT = the machine SOURCE TREE (Spec #3202). The bare run is what CI
    # executes, so it must measure the crate, not the ~35-line shim at the
    # documented path: a guard aimed at the shim finds no adapter module, no mock
    # implementation and no spawn, i.e. a green that measures nothing.
    $Target = Join-Path $PSScriptRoot 'pipeline/src'
}

# Tree mode vs file mode. A DIRECTORY is scanned by LAYOUT (one concern per file is
# what makes the path the structure); a FILE keeps the pre-#3202 single-file
# brace-scoped scan, so every -SelfTest fixture keeps its exact meaning.
$TreeMode = Test-Path -LiteralPath $Target -PathType Container

# Constructed, never spelled (G-431). The two halves are given as ASCII codes so
# not even a concatenation of literals appears in this file: this script is a
# greppable artifact and a ban that spells its subject is the first hit of its own
# absence guard.
$MockToken  = [string][char]109 + [string][char]111 + [string][char]99 + [string][char]107 + [string][char]95 + [string][char]109 + [string][char]111 + [string][char]100 + [string][char]101
$SpawnToken = [string][char]67 + [string][char]111 + [string][char]109 + [string][char]109 + [string][char]97 + [string][char]110 + [string][char]100 + ([string][char]58 + [string][char]58) + [string][char]110 + [string][char]101 + [string][char]119 + [string][char]40
$ChildToken = [string][char]46 + [string][char]115 + [string][char]112 + [string][char]97 + [string][char]119 + [string][char]110 + [string][char]40 + [string][char]41

if ($MockToken.Length -lt 4 -or $SpawnToken.Length -lt 4 -or $ChildToken.Length -lt 3) {
    Write-Output 'ERROR: token construction failed - refusing to scan with a degenerate predicate'
    exit 2
}

# The named survivors AC4 keeps, by enclosing `fn` name.  Anything else outside
# the adapter modules is a violation.
$Survivors = @(
    'guard_worktree_simulation',
    'is_hex_sha',
    'main'
)

# The adapter modules: every ban is scoped to "outside these".
$AdapterModules = @('adapters', 'mock_adapters')

# ── Structural helpers ───────────────────────────────────────────────────────

# Return a per-line brace depth map plus, for each `mod <name> {` declaration,
# the [start, end] line range of its BODY.  Line indices are 0-based internally.
function Get-Structure {
    param([string[]]$Lines)

    $depth = New-Object int[] $Lines.Count
    $modRanges = @{}
    $d = 0
    $openStack = New-Object System.Collections.Stack

    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        # Record the depth AT THE START of the line (before this line's braces).
        $depth[$i] = $d

        # A module declaration opens a body.  Matched on the declaration form only
        # -- `mod name {` at line start (possibly `pub(crate) mod`).
        $modMatch = [regex]::Match($line, '^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{')
        if ($modMatch.Success) {
            $openStack.Push(@{ Name = $modMatch.Groups[1].Value; Depth = $d; Line = $i })
        }

        # Count braces OUTSIDE string literals and `//` comments on this line.
        # A naive count would be defeated by a brace inside a string.
        $stripped = Remove-NonCode -Line $line
        foreach ($ch in $stripped.ToCharArray()) {
            if ($ch -eq '{') { $d++ }
            elseif ($ch -eq '}') {
                $d--
                if ($openStack.Count -gt 0 -and $openStack.Peek().Depth -eq $d) {
                    $top = $openStack.Pop()
                    $modRanges[$top.Name] = @($top.Line, $i)
                }
            }
        }
    }

    return @{ Depth = $depth; Last = $d; Ranges = $modRanges }
}

# Strip string literals, char literals and `//` comments so brace counting is
# immune to code-shaped text inside them.  Raw strings (`r"..."`) are handled by
# treating them like ordinary literals; the machine uses none.
function Remove-NonCode {
    param([string]$Line)

    $out = New-Object System.Text.StringBuilder
    $i = 0
    $inStr = $false
    while ($i -lt $Line.Length) {
        $c = $Line[$i]
        if ($inStr) {
            if ($c -eq '\' -and ($i + 1) -lt $Line.Length) { $i += 2; continue }
            if ($c -eq '"') { $inStr = $false }
            $i++
            continue
        }
        if ($c -eq '/' -and ($i + 1) -lt $Line.Length -and $Line[$i + 1] -eq '/') { break }
        if ($c -eq '"') { $inStr = $true; $i++; continue }
        [void]$out.Append($c)
        $i++
    }
    return $out.ToString()
}

# The enclosing `fn` name for a line, scanning upward for the nearest
# `fn <name>` declaration.  Returns '' when none is found (module scope).
function Get-EnclosingFn {
    param([string[]]$Lines, [int]$LineIndex)

    for ($i = $LineIndex; $i -ge 0; $i--) {
        $m = [regex]::Match($Lines[$i], '(?:^|\s)fn\s+([A-Za-z_][A-Za-z0-9_]*)')
        if ($m.Success) { return $m.Groups[1].Value }
    }
    return ''
}

# ── The scan ─────────────────────────────────────────────────────────────────

function Invoke-SeamScan {
    param([string[]]$Lines, $Layout = $null)

    $struct = Get-Structure -Lines $Lines
    if ($null -eq $Layout -and $struct.Last -ne 0) {
        return @{ Ok = $false; Fatal = "unbalanced braces (final depth $($struct.Last)) - the guard refuses to guess"; Hits = @() }
    }

    $hits = @()
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        if ($line.Contains($MockToken)) {
            # TREE mode: classification is the FILE's path ($Layout.InAdapter), not a
            # brace-located module - there is no `mod mock_adapters` in the crate.
            $inAdapter = if ($null -ne $Layout) { [bool]$Layout.InAdapter } else { $AdapterModules -contains (Get-EnclosingMod -Struct $struct -LineIndex $i) }
            if (-not $inAdapter) {
                $fn = Get-EnclosingFn -Lines $Lines -LineIndex $i
                $isSurvivor = $Survivors -contains $fn
                $hits += [pscustomobject]@{
                    Kind = 'mock-predicate'; Line = ($i + 1); Fn = $fn
                    Survivor = $isSurvivor; Text = $line.Trim()
                }
            }
        }
    }

    $spawns = @()
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        if ($line.Contains($SpawnToken) -or $line.Contains($ChildToken)) {
            $inAdapter = if ($null -ne $Layout) { [bool]$Layout.InAdapter } else { $AdapterModules -contains (Get-EnclosingMod -Struct $struct -LineIndex $i) }
            if (-not $inAdapter) {
                $fn = Get-EnclosingFn -Lines $Lines -LineIndex $i
                $spawns += [pscustomobject]@{
                    Kind = 'raw-spawn'; Line = ($i + 1); Fn = $fn
                    Survivor = $false; Text = $line.Trim()
                }
            }
        }
    }

    return @{ Ok = $true; Fatal = ''; Hits = $hits; Spawns = $spawns; Ranges = $struct.Ranges }
}

# Which (if any) adapter module body contains this line.
function Get-EnclosingMod {
    param($Struct, [int]$LineIndex)

    foreach ($name in $Struct.Ranges.Keys) {
        $r = $Struct.Ranges[$name]
        if ($LineIndex -ge $r[0] -and $LineIndex -le $r[1]) { return $name }
    }
    return ''
}

# ---- F-20: mock reachability -------------------------------------------------
#
# AC4's SECOND leg, and the reason it is a separate assertion: the named-survivor
# SET is satisfied by the forbidden world in which the mock was DELETED.  A mock
# that is not an implementation is not a mock; a mock whose implementation is
# never selected is not reachable.  Both are asserted here.
#
# `MockGithubApi` / `MockGit` / `MockWorkspace` are NOT banned vocabulary anywhere
# (they are the mock the guard exists to keep), so they are spelled literally.
# The bans stay constructed (G-431): only the ALLOWED names appear in clear text.
#
# The three matching patterns use `\b` deliberately, and it is load-bearing:
# `MockGit` is a PREFIX of `MockGithubApi`, so a substring test for the type name
# would be satisfied by the other type's reference and read green through a
# genuinely broken selection arm.

$MockTypes = @(
    [pscustomobject]@{
        Name = 'MockGithubApi'
        Trait = 'GithubApi'
        Display = 'impl GithubApi for MockGithubApi'
        HeaderPattern = 'impl\s+GithubApi\s+for\s+MockGithubApi\b'
        SelPattern = '&\s*MockGithubApi\b'
    },
    [pscustomobject]@{
        Name = 'MockGit'
        Trait = 'Git'
        Display = 'impl Git for MockGit'
        HeaderPattern = 'impl\s+Git\s+for\s+MockGit\b'
        SelPattern = '&\s*MockGit\b'
    },
    [pscustomobject]@{
        Name = 'MockWorkspace'
        Trait = 'Workspace'
        Display = 'impl Workspace for MockWorkspace'
        HeaderPattern = 'impl\s+Workspace\s+for\s+MockWorkspace\b'
        SelPattern = '&\s*MockWorkspace\b'
    }
)

# The [start, end] line range of the brace-delimited body opened at (or just
# after) $StartIndex.  Returns $null when the body never closes within the file -
# the caller refuses to guess rather than scanning to EOF.  `$null` is load-bearing:
# the loop bounds are recomputed from it, so a missing range must not silently
# become 0..0 (an empty body reads as "nothing wrong").
function Get-BlockRange {
    param([string[]]$Lines, [int]$StartIndex)

    $d = 0
    $found = $false
    for ($i = $StartIndex; $i -lt $Lines.Count; $i++) {
        $stripped = Remove-NonCode -Line $Lines[$i]
        foreach ($ch in $stripped.ToCharArray()) {
            if ($ch -eq '{') { $d++; $found = $true }
            elseif ($ch -eq '}') { $d-- }
        }
        if ($found -and $d -eq 0) { return @($StartIndex, $i) }
        # A signature whose body never opens within a dozen lines is not a body.
        if (-not $found -and (($i - $StartIndex) -gt 12)) { break }
    }
    return $null
}

# Assert the mock is reachable AS A TRAIT IMPLEMENTATION inside the structurally
# located `mod mock_adapters` body, and that `fn select` reaches each type.
function Invoke-ReachabilityScan {
    param([string[]]$Lines, $Struct, [switch]$UseWholeText)

    $problems = @()
    $impls = @()
    $selected = @()
    $selectLine = -1

    if ($UseWholeText) {
        # TREE mode: the mock's home is `src/adapters/mock/**`, already concatenated
        # by the caller. The body IS the text; an empty one is the deleted mock.
        if ($Lines.Count -lt 2) {
            return @{
                Ok = $false
                Problems = @('structural: the adapters/mock/** tree is EMPTY - the mock was deleted')
                Impls = @(); Selected = @(); SelectLine = -1
            }
        }
        $startLine = 0
        $endLine = $Lines.Count - 1
    } elseif (-not $Struct.Ranges.ContainsKey('mock_adapters')) {
        return @{
            Ok = $false
            Problems = @("structural: 'mod mock_adapters' was not located - the mock is not an adapter module at all")
            Impls = @(); Selected = @(); SelectLine = -1
        }
    }

    if (-not $UseWholeText) {
        $r = $Struct.Ranges['mock_adapters']
        $startLine = [int]$r[0]
        $endLine = [int]$r[1]
    }

    if (($endLine - $startLine) -lt 2) {
        return @{
            Ok = $false
            Problems = @(("structural: the mock body is EMPTY (lines " + ($startLine + 1) + ".." + ($endLine + 1) + ") - the mock was deleted"))
            Impls = @(); Selected = @(); SelectLine = -1
        }
    }

    $bodyLines = @()
    for ($i = $startLine; $i -le $endLine; $i++) { $bodyLines += $Lines[$i] }
    $bodyText = ($bodyLines -join "`n")

    foreach ($t in $MockTypes) {
        if ([regex]::IsMatch($bodyText, $t.HeaderPattern)) {
            $impls += $t.Name
        } else {
            $problems += ("missing trait impl under adapters/mock/** (mod mock_adapters in file mode): " + $t.Display + " - the mock is not reachable as a " + $t.Trait + " implementation")
        }
    }

    for ($i = $startLine; $i -le $endLine; $i++) {
        if ($Lines[$i] -match '(?:^|\s)(?:pub\s+)?fn\s+select\s*\(') { $selectLine = $i; break }
    }
    if ($selectLine -lt 0) {
        $problems += "structural: 'fn select' was not located inside mod mock_adapters - the ONE world-selecting read is gone"
    } else {
        $range = Get-BlockRange -Lines $Lines -StartIndex $selectLine
        if ($null -eq $range) {
            $problems += ("structural: 'fn select' at line " + ($selectLine + 1) + " has no balanced body - the guard refuses to guess which arm is the mock arm")
        } else {
            $selText = (@($Lines[$range[0]..$range[1]]) -join "`n")
            foreach ($t in $MockTypes) {
                if ([regex]::IsMatch($selText, $t.SelPattern)) {
                    $selected += $t.Name
                } else {
                    $problems += ("select() does not reach " + $t.Name + " - the impl exists but is NOT SELECTED (the forbidden unreachable-mock world)")
                }
            }
        }
    }

    return @{
        Ok = ($problems.Count -eq 0)
        Problems = $problems
        Impls = $impls
        Selected = $selected
        SelectLine = $selectLine
    }
}

# ---- -CiPatch: the staged CI change (ST-5d) ---------------------------------
#
# WHY THIS EXISTS: round 1 shipped a commit message saying the CI wiring "is
# staged" at a path under `.opencode/tmp/` - which is GITIGNORED, so the claim was
# unsatisfiable by construction, and the file never existed. THIS MODE IS THE
# DISCRIMINATOR the round was missing: existence + applicability as a machine
# check whose output is quoted, instead of a narrative.
#
# It NEVER writes and never applies the patch. `.github/workflows/**` is
# human-applied (the 2026-11-27 decision), so the deliverable here is a full
# replacement file the round's own commit CAN carry, verified against a
# rebuild from the SHIPPED workflow.

function Find-RepoRoot {
    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) { $candidates += $PSScriptRoot }
    $candidates += (Get-Location).Path
    foreach ($c in $candidates) {
        $d = $c
        for ($i = 0; $i -lt 10 -and -not [string]::IsNullOrWhiteSpace($d); $i++) {
            if (Test-Path -LiteralPath (Join-Path $d '.github/workflows/validate.yml') -PathType Leaf) { return $d }
            $parent = Split-Path -Path $d -Parent
            if ($parent -eq $d) { break }
            $d = $parent
        }
    }
    return ''
}

# The line array of ONE job from `  <name>:` to the next 2-space-indent job key.
# Scoped this way so the F-23(c) facts are read from the docs-validate JOB and not
# from anywhere else in a 600-line workflow.
function Get-JobLines {
    param([string[]]$Lines, [string]$JobName)

    $start = -1
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        if ($Lines[$i] -match ('^\s{2}' + [regex]::Escape($JobName) + ':\s*$')) { $start = $i; break }
    }
    if ($start -lt 0) { return @() }
    $out = @($Lines[$start])
    for ($i = $start + 1; $i -lt $Lines.Count; $i++) {
        # A job body is INDENTED past the job key. The population ends at the first
        # line that starts at exactly two spaces (the next job key, OR a between-jobs
        # comment such as `  # rust-validate ...`) or at column 0. Breaking only on
        # `  key:` would let the next job's COMMENT BANNER be consumed, and a banner
        # mentioning the guard would then satisfy a fact inside the wrong job.
        if ($Lines[$i] -match '^ {2}\S') { break }
        if ($Lines[$i] -match '^\S') { break }
        $out += $Lines[$i]
    }
    # `,$out` - NOT `$out`. A single-line job would otherwise unroll to a bare
    # string and `foreach` over it iterates once instead of once per line, silently
    # reducing a two-step job to its first line and reporting 3/4 forever.
    return ,$out
}

# The path entries of one `paths-filter` filter (e.g. `docs`), from the `filters: |`
# block. Scoped to the named filter so an entry in the `ui` filter cannot satisfy
# a `docs` fact.
function Get-FilterEntries {
    param([string[]]$Lines, [string]$Name)

    $entries = @()
    $inFilters = $false
    $inTarget = $false
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $l = $Lines[$i]
        if ($l -match '^\s*filters:\s*\|\s*$') { $inFilters = $true; $inTarget = $false; continue }
        if (-not $inFilters) { continue }
        # The filter block lives inside the `paths` job's `with:`; a line at column
        # 0 ends the document region, and the next 2-space key is a JOB that ends
        # the population. Without this a later `docs:`-shaped key elsewhere could
        # re-open the target and satisfy a fact from a filter this predicate never
        # claims to read.
        if ($l -match '^\S') { break }
        if ($l -match '^ {2}\S') { break }
        $m = [regex]::Match($l, '^(\s+)([A-Za-z0-9_-]+):\s*$')
        if ($m.Success -and $m.Groups[1].Value.Length -le 16) {
            $inTarget = ($m.Groups[2].Value -eq $Name)
            continue
        }
        if ($inTarget) {
            $e = [regex]::Match($l, "^\s*-\s*'([^']+)'\s*$")
            if ($e.Success) { $entries += $e.Groups[1].Value }
        }
    }
    return ,$entries
}

# Unwrap EXACTLY one level of the array wrap the section helpers above use
# (`return ,$out`).
#
# WHY THIS EXISTS (measured 2026-11-30): the helpers return `,$out` so a 0- or 1-line
# job keeps its ARRAY shape, but a PowerShell pipeline enumerates only ONE level of a
# command's output - the wrapped array therefore arrives downstream as a SINGLE object.
# Piping it through `Where-Object { $_ -is [string] }` drops it WHOLE (an array is not a
# string), so every fact read false: on a tree the shipped workflow demonstrably wires,
# `Test-F23` read 0/4, `$alreadyApplied` could never become true, and `-CiPatch`
# reported "the shipped validate.yml does not carry the anchors" - a false claim about a
# correctly wired workflow.
#
# The helpers keep their array-shape contract (a future 0/1-line job still arrives as an
# array, never as a bare string); the ONE place that reads them normalises HERE. The
# shape test accepts BOTH forms on purpose, so a later change to either producer cannot
# silently restore the defect - and CIPATCH CONTROL 4 asserts the ELEMENT types, so a
# reintroduced wrap is RED rather than merely wrong.
function Get-LineList {
    param($Wrapped)

    $flat = @($Wrapped)
    if ($flat.Count -eq 1 -and $flat[0] -is [array]) { $flat = $flat[0] }
    return @($flat)
}

# The F-23(c) predicate: FOUR facts, each reported separately so a partial patch
# names WHICH fact is missing instead of reading as "not 4".
function Test-F23 {
    param([string[]]$Lines)

    # BOTH reads go through `Get-LineList` (see above): the helpers return their line
    # arrays WRAPPED, and a pipeline consumes only one level, so the wrap MUST be undone
    # before the `-is [string]` filter - otherwise the filter drops the whole array and
    # every fact is false (the measured defect, 2026-11-30).
    #
    # The `-is [string]` filter keeps its original job. A missing job returns a nested
    # empty array (PowerShell collapses `return @()` to $null, so the helper returns
    # `,@()` to keep its shape) and `foreach` over that shape yields ONE element that is
    # an empty array. `$emptyArray -notmatch 'run:'` is falsy, so BOTH `continue` guards
    # would fall through and `if ($l -match '-SelfTest')` would be false - setting
    # `$guardStep = $true` for a job that does not exist. That is a 4/4 on a workflow
    # with no guard at all: the exact false green this mode exists to prevent. Filtering
    # to strings removes that hazard, and `Get-LineList` removes the opposite one.
    $job = @(Get-LineList (Get-JobLines -Lines $Lines -JobName 'docs-validate') | Where-Object { $_ -is [string] })
    $docs = @(Get-LineList (Get-FilterEntries -Lines $Lines -Name 'docs') | Where-Object { $_ -is [string] })

    $guardStep = $false
    $guardSelfTest = $false
    foreach ($l in $job) {
        if ($l -notmatch '^\s*run:\s') { continue }
        if ($l -notmatch 'check-ports-seam\.ps1') { continue }
        if ($l -match '\-SelfTest') { $guardSelfTest = $true } else { $guardStep = $true }
    }

    $filterGuard = $false
    $filterState = $false
    $filterTree = $false
    foreach ($e in $docs) {
        if ($e -match 'check-ports-seam\.ps1') { $filterGuard = $true }
        if ($e -match 'pipeline-state\.rs') { $filterState = $true }
        if ($e -match '\.opencode/scripts/pipeline/\*\*') { $filterTree = $true }
    }

    $facts = [ordered]@{
        'a check step naming the guard'          = $guardStep
        'a -SelfTest step'                       = $guardSelfTest
        'the docs filter naming the guard'       = $filterGuard
        # Re-cut by Spec #3202: the machine is a crate behind a shim, so the filter
        # entry that makes the guard run on a MACHINE change is the TREE glob. The
        # shim entry stays in the filter (a shim edit must still start this job) but
        # it is no longer the fact that carries the property - a filter naming only
        # the shim would run the guard on the one file the guard does not read.
        'the docs filter naming the machine tree' = $filterTree
    }
    $n = 0
    foreach ($k in $facts.Keys) { if ($facts[$k]) { $n++ } }
    return [pscustomobject]@{ Facts = $facts; Count = $n }
}

# Rebuild the expected pending text from the SHIPPED workflow: the THREE coupled
# edits, six inserted lines, at CONTENT anchors (never line numbers - a moved
# workflow must redden instead of silently staging a stale copy).
function New-PatchedWorkflow {
    param([string[]]$Lines)

    $out = New-Object System.Collections.ArrayList
    foreach ($l in $Lines) { [void]$out.Add($l) }

    # (i)+(ii)+(iii) the THREE `docs` filter entries, before the validate.yml entry in
    # the SAME filter (that path appears in three filters, so the anchor pair matters).
    # THREE since Spec #3202: the guard, the shim at the documented path, and the
    # crate tree the guard scans.
    $anchor = -1
    for ($i = 0; $i -lt $out.Count; $i++) {
        if ($out[$i] -match "^\s*-\s*'.*check-navigation-prose-retired\.ps1'\s*$") { $anchor = $i; break }
    }
    if ($anchor -lt 0) { return $null }
    $insAt = -1
    for ($i = $anchor + 1; $i -lt $out.Count; $i++) {
        if ($out[$i] -match "^\s+-\s*'\.github/workflows/validate\.yml'\s*$") { $insAt = $i; break }
        # A BLANK line or a `#` COMMENT is not a moved anchor. YAML comments open and
        # close nothing, and the shipped `docs` filter carries an explanatory comment
        # between the nav-guard entry and this one (validate.yml:69-74) - treating it as
        # "not an entry" ended the scan early and made the rebuild claim the workflow had
        # MOVED, the second false claim this repair removes. A comment cannot walk the
        # scan into another filter either: a filter/job key is a real line and breaks on
        # the last clause below.
        if ($out[$i] -match '^\s*$') { continue }
        if ($out[$i] -match '^\s*#') { continue }
        if ($out[$i] -notmatch "^\s+-\s*'") { break }
    }
    if ($insAt -lt 0) { return $null }
    # Indentation is DERIVED from the anchor line, not hardcoded: the workflow is a
    # 600-line document a human owns, so a re-indent must change the expected text
    # honestly rather than be papered over by a fixed 14 spaces.
    $filterIndent = ([regex]::Match($out[$insAt], '^(\s*)-\s*')).Groups[1].Value
    $out.Insert($insAt, ($filterIndent + "- '.opencode/scripts/pipeline/**'"))
    $out.Insert($insAt, ($filterIndent + "- '.opencode/scripts/pipeline-state.rs'"))
    $out.Insert($insAt, ($filterIndent + "- '.opencode/scripts/check-ports-seam.ps1'"))

    # (iii) the two steps, after the nav-guard `-SelfTest` run line.
    $stepAnchor = -1
    for ($i = 0; $i -lt $out.Count; $i++) {
        if ($out[$i] -match '^\s*run:\s+.*check-navigation-prose-retired\.ps1\s+-SelfTest\s*$') { $stepAnchor = $i; break }
    }
    if ($stepAnchor -lt 0) { return $null }
    # Same reasoning: the step's own `- name:` and `run:` indents are read off the
    # nav guard's step above, so this rebuild tracks the shipped shape.
    $nameIndent = ''
    $runIndent = (([regex]::Match($out[$stepAnchor], '^(\s*)')).Groups[1].Value)
    for ($i = $stepAnchor; $i -ge 0; $i--) {
        $m = [regex]::Match($out[$i], '^(\s*)-\s*name:\s')
        if ($m.Success) { $nameIndent = $m.Groups[1].Value; break }
    }
    if ($nameIndent -eq '') { return $null }
    $block = @(
        ($nameIndent + '- name: Ports seam guard'),
        ($runIndent + 'run: pwsh -NoProfile -File .opencode/scripts/check-ports-seam.ps1'),
        ($nameIndent + '- name: Ports seam guard (self-test)'),
        ($runIndent + 'run: pwsh -NoProfile -File .opencode/scripts/check-ports-seam.ps1 -SelfTest')
    )
    for ($k = 0; $k -lt $block.Count; $k++) { $out.Insert($stepAnchor + 1 + $k, $block[$k]) }

    $res = @()
    foreach ($l in $out) { $res += $l }
    return ,$res
}

# The doc-claim invariant, in BOTH directions. The workflow is the FACT; the skill
# text must agree with it. A doc claiming done against an unwired workflow is the
# exact defect this round exists to repair, so it is a violation here, not prose.
function Test-DocClaim {
    param([string[]]$WorkflowLines, [string]$SkillText)

    $f = Test-F23 -Lines $WorkflowLines
    $wired = ($f.Count -eq 4)
    # A NEGATED claim is not a claim. The pending sentence the fix plan asks for
    # legitimately contains the words "not yet CI-wired ...", so a naive
    # `-match 'CI-wired in'` would read the CORRECT doc as the round-1 defect and
    # redden a good tree.
    #
    # The negation must be ADJACENT to the phrase, and that adjacency is the whole
    # requirement - a windowed scan ("is there a 'not' within N chars") was the
    # first form written here and it read the SHIPPED false sentence
    # ("...the guard could not run. **CI-wired in `docs-validate`...") as negated,
    # because "could not run" sits a few words earlier. That is a false green on
    # exactly the defect this mode exists to catch, so the prefix is anchored to
    # the phrase, allowing only the markdown emphasis/space between them.
    $claimsWired = $false
    foreach ($m in [regex]::Matches($SkillText, 'CI-wired in')) {
        # A 32-character window: the anchored `$` is what makes this safe, so a
        # BIGGER window cannot create a false negative - it only has more chance to
        # see an adjacent `not`. The shipped false sentence
        # ("...could not run. **CI-wired in `docs-validate`...") is correctly NOT
        # read as negated, because "not run. **" does not end the prefix.
        $from = [Math]::Max(0, $m.Index - 32)
        $prefix = $SkillText.Substring($from, $m.Index - $from)
        if ($prefix -notmatch '(?i)(\bnot\s+(yet\s+)?|\bnever\s+|\bisn''t\s+|\bn''t\s+)[*_`\s]*$') {
            $claimsWired = $true
            break
        }
    }
    $claimsPending = ($SkillText -match '(?i)pending human application') -or
                     ($SkillText -match '(?i)not yet CI-wired') -or
                     ($SkillText -match '(?i)not CI-wired') -or
                     ($SkillText -match '(?i)wiring: not yet applied')
    $namesPath = ($SkillText -match 'validate-yml-pending-3200')

    if ($wired) {
        $ok = $claimsWired -and (-not $claimsPending)
        $detail = 'wired: the workflow names the guard, so SKILL.md must claim CI-wired and must NOT claim pending'
    } else {
        $ok = $claimsPending -and (-not $claimsWired) -and $namesPath
        $detail = 'pending: the workflow does NOT name the guard, so SKILL.md must state the wiring is pending (naming the staged path) and must NOT claim CI-wired'
    }
    return [pscustomobject]@{
        Ok = $ok; Wired = $wired; ClaimsWired = $claimsWired
        ClaimsPending = $claimsPending; NamesPath = $namesPath; Detail = $detail
    }
}

# Strip a trailing CR and trailing blank lines, so the EOL-insensitive byte
# compare cannot redden on the difference between a file written on Windows and the
# same content written on Linux - a difference that is not a content difference.
function ConvertTo-NormalizedLines {
    param([string[]]$Lines)

    $o = New-Object System.Collections.ArrayList
    foreach ($l in $Lines) { [void]$o.Add(($l -replace "`r$", '')) }
    while ($o.Count -gt 0 -and $o[$o.Count - 1] -eq '') { $o.RemoveAt($o.Count - 1) }
    $res = @()
    foreach ($l in $o) { $res += $l }
    return ,$res
}

# ---- -Ac3Trace: the AC3 instrument (GIT_TRACE2_EVENT receipt) ----------------
#
# Run a command line VERBATIM in a bounded child whose environment carries
# `GIT_TRACE2_EVENT`. Verbatim-to-a-temp-.ps1 is the sanctioned transport already
# committed as `.opencode/scripts/run-exitcode.ps1`. TWO commitments here, both
# copied from that wrapper rather than re-invented:
#   * the spawn goes through `detach-process.psm1` (the ONE handle-whitelist
#     primitive, G-450), so the child cannot inherit this script's stdout/stderr
#     handles and a grandchild holding a pipe can never turn a finished run into
#     an inline hang;
#   * the trace variable is set INSIDE the child script, so the guard's own
#     process never carries a trace variable and the control arm cannot
#     contaminate the measured arm. Nothing is evaluated in THIS process - the
#     child script is written to a temp file and run as a process (`iex` appears
#     nowhere in this guard).
function Invoke-TracedChild {
    param([string]$CommandLine, [string]$TracePath, [int]$TimeoutSecs = 900)

    $modulePath = Join-Path $PSScriptRoot 'detach-process.psm1'
    if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
        return @{ Ok = $false; Code = -1; Bounded = $false; Why = ('detach-process.psm1 not found at ' + $modulePath) }
    }
    try {
        Import-Module $modulePath -ErrorAction Stop
    } catch {
        return @{ Ok = $false; Code = -1; Bounded = $false; Why = ('detach-process.psm1 failed to load: ' + $_.Exception.Message) }
    }
    $tempRoot = [System.IO.Path]::GetTempPath()
    $stamp = [Guid]::NewGuid().ToString('N')
    $scriptPath = Join-Path $tempRoot ('fredo-ac3trace-' + $stamp + '.ps1')
    $stdoutPath = Join-Path $tempRoot ('fredo-ac3trace-' + $stamp + '.stdout.log')
    $stderrPath = Join-Path $tempRoot ('fredo-ac3trace-' + $stamp + '.stderr.log')

    # The trace path is single-quoted with '' escaping: a PowerShell literal that
    # cannot end early, whatever the temp directory contains.
    #
    # WHAT THE COUNT MEANS, stated from git's own api-trace2 spec rather than
    # assumed: `GIT_TRACE2_EVENT` makes EACH git process write its own events, and
    # every git process emits exactly one `start` event carrying `argv`. So a count
    # over `start` events IS a count of git PROCESS SPAWNS - which is what AC3
    # asserts ("spawned at most once"), not a port-call count and not an inference.
    # A git child of a git process (a remote helper, index-pack) is itself a spawn
    # and is correctly counted as one.
    #
    # NESTING IS PINNED TO 0 and the spec says what it does: it "can be used to
    # filter deeply nested REGIONS and DATA events" (default 2). It does NOT gate
    # `start`. Pinning it to 0 keeps the trace free of region/data noise so the
    # reading is only the spawn receipts, and it is pinned rather than inherited so
    # an ambient setting cannot change the volume of the file being counted.
    $quoted = "'" + ($TracePath -replace "'", "''") + "'"
    $header = '$env:GIT_TRACE2_EVENT = ' + $quoted + "`r`n" + '$env:GIT_TRACE2_EVENT_NESTING = ''0''' + "`r`n"
    $trailer = "`r`nif (`$null -ne `$LASTEXITCODE) { exit `$LASTEXITCODE } else { exit 0 }`r`n"
    [System.IO.File]::WriteAllText($scriptPath, ($header + $CommandLine + $trailer), (New-Object System.Text.UTF8Encoding($true)))

    $hostExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $argString = '-NoProfile -ExecutionPolicy Bypass -File "' + $scriptPath + '"'

    $childPid = 0
    try {
        $childPid = Start-DetachedProcess -FilePath $hostExe -ArgumentString $argString -WorkingDirectory (Get-Location).Path -StdOutPath $stdoutPath -StdErrPath $stderrPath
    } catch {
        try { Remove-Item -LiteralPath $scriptPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue } catch { }
        return @{ Ok = $false; Code = -1; Bounded = $false; Why = $_.Exception.Message }
    }
    if ($childPid -le 0) {
        try { Remove-Item -LiteralPath $scriptPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue } catch { }
        return @{ Ok = $false; Code = -1; Bounded = $false; Why = 'Start-DetachedProcess returned no pid' }
    }

    $code = Wait-DetachedChild -ProcessId $childPid -TimeoutSecs $TimeoutSecs
    $bounded = ($null -ne $code)
    $exit = -1
    if ($bounded) {
        $exit = [int]$code
    } else {
        try { Stop-Process -Id $childPid -Force -ErrorAction SilentlyContinue } catch { }
    }

    # The child's transcript, read with FILE_SHARE_READ|WRITE. `File.ReadAllText`'s
    # default FileShare.Read throws a sharing violation while a grandchild still
    # holds the write handle, which would lose a COMPLETED child's output - the
    # exact trap `.opencode/scripts/run-exitcode.ps1` documents. Capped so the
    # instrument's result stays a result and not a log dump.
    $transcript = ''
    $stream = $null
    $reader = $null
    try {
        if (Test-Path -LiteralPath $stdoutPath -PathType Leaf) {
            $stream = [System.IO.File]::Open($stdoutPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
            $reader = New-Object System.IO.StreamReader($stream)
            $transcript = $reader.ReadToEnd()
        }
    } catch {
        $transcript = ''
    } finally {
        if ($null -ne $reader) { $reader.Dispose() } elseif ($null -ne $stream) { $stream.Dispose() }
    }
    if ($transcript.Length -gt 4000) { $transcript = $transcript.Substring(0, 4000) + "`n...[truncated]" }

    try { Remove-Item -LiteralPath $scriptPath -Force -ErrorAction SilentlyContinue } catch { }
    try { Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue } catch { }

    return @{ Ok = $true; Code = $exit; Bounded = $bounded; Why = ''; Out = $transcript }
}

# ---- -SelfTest's argument-contract control: run THIS script as a child ------
#
# Run THIS script as a child with an explicit argv and return its PROCESS exit
# code. The seventh -SelfTest control is the one caller: the argument contract is a
# property of the PROCESS (what `-File <script>` returns), so the only way the
# guard can exercise it is across a process boundary. That is exactly what was
# missing - all six older controls exercise the SCANNER, so the guard could be
# green while its argument block silently ran the wrong mode.
#
# WHY NOT `detach-process.psm1` HERE (the module `-Ac3Trace -Child` uses): that
# module is Win32 CreateProcessW P/Invoke, and `-SelfTest` is a CI leg that runs on
# ubuntu-latest under pwsh. Its G-450 reason does not apply to these two children
# either: both are THIS script in the argument-refusal / plain-scan path, neither
# spawns a process of its own, and each completes in milliseconds - so no grandchild
# can hold the caller's pipe after the verdict printed. The host is the CURRENT
# PowerShell (`(Get-Process -Id $PID).Path`), so a pwsh parent runs a pwsh child and
# a Windows PowerShell parent a Windows PowerShell child; nothing is hardcoded.
function Invoke-SelfChild {
    param([string[]]$ArgumentList = @())

    # The subject is THIS file, located at run time ($SelfPath, captured at the top
    # from $PSCommandPath / $MyInvocation). A copy of the guard must test the copy
    # that is running; a hardcoded repo path would test a different file.
    if ([string]::IsNullOrWhiteSpace($SelfPath) -or -not (Test-Path -LiteralPath $SelfPath -PathType Leaf)) {
        return @{ Ok = $false; Code = -1; Why = 'could not locate this script (PSCommandPath / MyInvocation.MyCommand.Path)'; Out = '' }
    }

    $hostExe = ''
    try { $hostExe = (Get-Process -Id $PID).Path } catch { $hostExe = '' }
    if ([string]::IsNullOrWhiteSpace($hostExe)) {
        try { $hostExe = [System.Diagnostics.Process]::GetCurrentProcess().MainModule.FileName } catch { $hostExe = '' }
    }
    if ([string]::IsNullOrWhiteSpace($hostExe) -or -not (Test-Path -LiteralPath $hostExe -PathType Leaf)) {
        return @{ Ok = $false; Code = -1; Why = 'could not locate the current PowerShell host'; Out = '' }
    }

    # `-ExecutionPolicy` exists on Windows only, and is added there only: this guard
    # may be launched with a process-scoped Bypass, which the child does not inherit,
    # so the flag keeps a policy-restricted host from refusing to run the child.
    $argv = @('-NoProfile')
    if ($env:OS -eq 'Windows_NT') { $argv += @('-ExecutionPolicy', 'Bypass') }
    $argv += @('-File', $SelfPath)
    foreach ($a in $ArgumentList) { $argv += [string]$a }

    $transcript = ''
    $code = -1
    try {
        # The call operator with an ARRAY of arguments: each element reaches the child
        # as ONE argument, so no quoting is re-invented here and `-BOGUSFLAG` reaches
        # the child as the parameter TOKEN it must be. The same property carries a path
        # containing spaces (C:\Code\fredo today, a runner's D:\a\... tomorrow):
        # $SelfPath is one ELEMENT of $argv, and no command-line STRING is built
        # anywhere in this function - there is nothing to quote wrongly.
        $transcript = (& $hostExe @argv | Out-String)
        $code = $LASTEXITCODE
    } catch {
        return @{ Ok = $false; Code = -1; Why = $_.Exception.Message; Out = '' }
    }
    if ($null -eq $code) { return @{ Ok = $false; Code = -1; Why = 'the child reported no exit code'; Out = $transcript } }
    if ($transcript.Length -gt 4000) { $transcript = $transcript.Substring(0, 4000) + "`n...[truncated]" }

    return @{ Ok = $true; Code = [int]$code; Why = ''; Out = $transcript }
}

# Every trace2 `start` event's `argv` array. Trace2 is written BY GIT, one `start`
# per process invocation, so a count over these lines is a genuine SPAWN receipt -
# not a port-call count and not an inference.
#
# The list is an ArrayList of WRAPPED records, not a nested array: `+= , $argv`
# relies on PowerShell's unrolling rules, which turn a one-record reading into a
# bare string and a two-record reading into a flat array of strings - both would
# silently corrupt the count.
function Get-Trace2Starts {
    param([string]$TracePath)

    if (-not (Test-Path -LiteralPath $TracePath -PathType Leaf)) { return @{ Exists = $false; Starts = @() } }

    $starts = New-Object System.Collections.ArrayList
    foreach ($raw in [System.IO.File]::ReadAllLines($TracePath)) {
        if ([string]::IsNullOrWhiteSpace($raw)) { continue }
        $obj = $null
        try { $obj = $raw | ConvertFrom-Json } catch { continue }
        if ($null -eq $obj) { continue }
        if ($obj.PSObject.Properties['event'] -eq $null) { continue }
        if ([string]$obj.event -ne 'start') { continue }
        if ($obj.PSObject.Properties['argv'] -eq $null) { continue }
        $argv = New-Object System.Collections.ArrayList
        foreach ($a in @($obj.argv)) { [void]$argv.Add([string]$a) }
        if ($argv.Count -gt 0) { [void]$starts.Add(@{ Argv = $argv.ToArray() }) }
    }
    return @{ Exists = $true; Starts = $starts.ToArray() }
}

# Classify one argv array. THE load-bearing distinction: git consumes the global
# `-C` option BEFORE dispatch, so a `-C`-prefixed invocation is an identity probe
# on a worktree and is NEVER root resolution. Under plain `GIT_TRACE` this
# information is already gone (measured: both forms trace identically), which is
# exactly why this mode uses trace2.
#
# `-C` is looked for across the WHOLE argv rather than only before `rev-parse`:
# `git -C <p> rev-parse` is the real form, but a `-C` anywhere in the invocation
# means the process was pointed at another directory, so treating it as an
# identity probe is the conservative reading - it can only keep a worktree action
# from being wrongly counted as root resolution, never the reverse.
function Get-GitClass {
    param([string[]]$Argv)

    if ($null -eq $Argv -or $Argv.Count -eq 0) { return 'other' }
    $rp = -1
    $hasTop = $false
    $hasC = $false
    for ($i = 0; $i -lt $Argv.Count; $i++) {
        if ($Argv[$i] -eq 'rev-parse' -and $rp -lt 0) { $rp = $i }
        if ($Argv[$i] -eq '--show-toplevel') { $hasTop = $true }
        if ($Argv[$i] -eq '-C') { $hasC = $true }
    }
    if ($rp -lt 0 -or -not $hasTop) { return 'other' }
    if ($hasC) { return 'identity-probe' }
    return 'root-resolution'
}

# The argv as a readable command line. trace2's argv[0] is the program
# (`git`/`git.exe`), so it is dropped when present - otherwise every printed line
# reads `git git rev-parse ...`.
function Format-Argv {
    param([string[]]$Argv)

    $parts = @()
    for ($i = 0; $i -lt $Argv.Count; $i++) {
        if ($i -eq 0 -and ($Argv[0] -match '(?i)(^|\\)git(\.exe)?$')) { continue }
        $parts += $Argv[$i]
    }
    if ($parts.Count -eq 0) { return ($Argv -join ' ') }
    return ('git ' + ($parts -join ' '))
}

# ---- Self-test ---------------------------------------------------------------

if ($SelfTest -and -not $CiPatch) {
    Write-Output '=== check-ports-seam : SelfTest ==='
    $failures = 0

    # The fixture is assembled from the constructed tokens, so the file under scan
    # behaves exactly like the real target: the fixture's own deliberate hits are
    # the controls' subjects.  EVERY concatenation is parenthesized: inside `@(...)`
    # the comma operator binds tighter than `+`, so an unparenthesized join splits
    # into three array items and the fixture silently degenerates (observed while
    # authoring this guard - the first SelfTest run reported 0 hits everywhere).
    $fixture = @(
        'pub trait Sample { fn raw(&self) -> u8; }',
        '',
        'mod adapters {',
        '    pub fn real() -> u8 {',
        ('        let cmd = ' + $SpawnToken + '"gh");'),
        '        let mut c = cmd;',
        ('        let _ = c' + $ChildToken + ';'),
        '        1',
        '    }',
        '}',
        '',
        'mod mock_adapters {',
        ('    pub fn ' + $MockToken + '() -> bool { true }'),
        '    pub struct MockGithubApi;',
        '    impl GithubApi for MockGithubApi {',
        '        fn raw(&self) -> u8 { 0 }',
        '    }',
        '    pub struct MockGit;',
        '    impl Git for MockGit {',
        '        fn raw(&self) -> u8 { 0 }',
        '    }',
        '    pub struct MockWorkspace;',
        '    impl Workspace for MockWorkspace {',
        '        fn raw(&self) -> u8 { 0 }',
        '    }',
        '    pub fn select() -> Ports {',
        ('        if ' + $MockToken + '() {'),
        '            Ports { gh: &MockGithubApi, git: &MockGit, ws: &MockWorkspace }',
        '        } else {',
        '            Ports { gh: &GhCliApi, git: &GitCli, ws: &FsWorkspace }',
        '        }',
        '    }',
        '}',
        '',
        'fn guard_worktree_simulation() -> bool {',
        ('    ' + $MockToken + '()'),
        '}',
        '',
        'fn is_hex_sha() -> bool {',
        ('    ' + $MockToken + '()'),
        '}',
        '',
        'fn main() {',
        ('    if ' + $MockToken + '() { }'),
        '}',
        ''
    )

    # CONTROL 1 (RED): an unaccounted predicate OUTSIDE the adapters must be caught.
    $planted = $fixture + @('fn rogue_branch() -> bool {', ('    ' + $MockToken + '()'), '}')
    $r1 = Invoke-SeamScan -Lines $planted
    $violators = @($r1.Hits | Where-Object { -not $_.Survivor })
    $rogue = @($violators | Where-Object { $_.Fn -eq 'rogue_branch' })
    if ($r1.Ok -and $rogue.Count -eq 1) {
        Write-Output '  CONTROL 1 (RED)  : an unaccounted mock-predicate outside the adapters IS caught - PASS'
    } else {
        Write-Output ('  CONTROL 1 (RED)  : FAIL (violators=' + $violators.Count + ', rogue=' + $rogue.Count + ')')
        $failures++
    }

    # CONTROL 2 (GREEN, the non-vacuity close): the named survivor set is ACCEPTED.
    # A control asserting a bare zero would redden here, which is the whole point:
    # AC4's named-survivor reading is what makes the property true rather than the
    # forbidden world in which the mock was deleted.
    $r2 = Invoke-SeamScan -Lines $fixture
    $sv = @($r2.Hits | Where-Object { $_.Survivor })
    $r2Unaccounted = @($r2.Hits | Where-Object { -not $_.Survivor })
    if ($r2.Ok -and ($r2Unaccounted.Count -eq 0) -and ($sv.Count -eq 3)) {
        Write-Output '  CONTROL 2 (GREEN): exactly the 3 named survivors are accepted (a bare zero would FAIL here) - PASS'
    } else {
        Write-Output ('  CONTROL 2 (GREEN): FAIL (survivor hits=' + $sv.Count + ', expected 3; unaccounted=' + $r2Unaccounted.Count + '; ok=' + $r2.Ok + '; fatal=' + $r2.Fatal + ')')
        $failures++
    }

    # CONTROL 3 (RED): a raw spawn outside the adapters must be caught, in BOTH
    # forms (a constructed command and a direct child spawn).
    $plantedSpawn = $fixture + @(
        'fn rogue_spawn() {',
        ('    let mut c = ' + $SpawnToken + '"git");'),
        ('    let _ = c' + $ChildToken + ';'),
        '}'
    )
    $r3 = Invoke-SeamScan -Lines $plantedSpawn
    $rogueSpawns = @($r3.Spawns | Where-Object { $_.Fn -eq 'rogue_spawn' })
    if ($r3.Ok -and ($rogueSpawns.Count -eq 2)) {
        Write-Output '  CONTROL 3 (RED)  : a raw spawn outside the adapters IS caught (both forms) - PASS'
    } else {
        Write-Output ('  CONTROL 3 (RED)  : FAIL (rogue spawn hits=' + $rogueSpawns.Count + ', expected 2)')
        $failures++
    }

    # CONTROL 4 (RED, F-20 leg): a DELETED mock trait implementation must be caught.
    # The mutation is the tester's failing leg, replayed on the fixture: the impl
    # header is renamed so the type exists but implements nothing.  A guard that
    # only counted the survivor set reads GREEN here - that is the measured hole
    # this control closes.
    $noGhImpl = @()
    foreach ($l in $fixture) { $noGhImpl += ($l -replace '^(\s*)impl GithubApi for MockGithubApi \{', '${1}impl GithubApi for MockGithubApiREMOVED {') }
    $noGhStruct = Get-Structure -Lines $noGhImpl
    $r4 = Invoke-ReachabilityScan -Lines $noGhImpl -Struct $noGhStruct
    # Name the MISSING-IMPL problem specifically. A loose `-match 'GithubApi'` would
    # also count a `select() does not reach MockGithubApi` violation (that string
    # contains `GithubApi`), so a control that expects exactly one hit would read
    # two and fail for the wrong reason.
    $r4Names = @($r4.Problems | Where-Object { $_ -match 'missing trait impl' -and $_ -match 'GithubApi' })
    if ($r4.Ok -eq $false -and $r4Names.Count -eq 1) {
        Write-Output '  CONTROL 4 (RED)  : a DELETED mock GithubApi impl IS caught (the delete-the-mock world no longer passes) - PASS'
    } else {
        Write-Output ('  CONTROL 4 (RED)  : FAIL (ok=' + $r4.Ok + ', problems naming GithubApi=' + $r4Names.Count + ', expected 1)')
        $failures++
    }

    # CONTROL 5 (RED, F-20 leg): an impl that EXISTS but is NOT SELECTED must be
    # caught.  The mutation: `select()`'s mock arm names only the real adapters,
    # so all three impls stay present and the reachability leg still has to bite.
    # NOTE the discriminating detail this control also pins: the real arm's
    # `&GhCliApi` / `&GitCli` / `&FsWorkspace` must NOT satisfy the mock patterns
    # (a substring test for `MockGit` inside `MockGithubApi` would).
    $unselect = @()
    foreach ($l in $fixture) {
        if ($l.Contains('Ports { gh: &MockGithubApi')) {
            $unselect += '            Ports { gh: &GhCliApi, git: &GitCli, ws: &FsWorkspace }'
        } else {
            $unselect += $l
        }
    }
    $unselectStruct = Get-Structure -Lines $unselect
    $r5 = Invoke-ReachabilityScan -Lines $unselect -Struct $unselectStruct
    $r5Sel = @($r5.Problems | Where-Object { $_ -match 'NOT SELECTED' })
    if ($r5.Ok -eq $false -and $r5Sel.Count -eq 3 -and $r5.Impls.Count -eq 3) {
        Write-Output '  CONTROL 5 (RED)  : a select() mock arm naming only the real adapters IS caught (all 3 impls present, all 3 unselected) - PASS'
    } else {
        Write-Output ('  CONTROL 5 (RED)  : FAIL (ok=' + $r5.Ok + ', unselected=' + $r5Sel.Count + '/3, impls=' + $r5.Impls.Count + '/3)')
        $failures++
    }

    # CONTROL 6 (GREEN, the non-vacuity close for controls 4/5): the pristine
    # three-impl fixture is ACCEPTED.  Without this, controls 4 and 5 would be a
    # leg that always reddens - the same defect class as a predicate that reads
    # green on everything.
    $r6 = Invoke-ReachabilityScan -Lines $fixture -Struct (Get-Structure -Lines $fixture)
    if ($r6.Ok -and $r6.Impls.Count -eq 3 -and $r6.Selected.Count -eq 3) {
        Write-Output '  CONTROL 6 (GREEN): the pristine 3-impl fixture is ACCEPTED (impls 3/3, selected 3/3) - PASS'
    } else {
        Write-Output ('  CONTROL 6 (GREEN): FAIL (ok=' + $r6.Ok + ', impls=' + $r6.Impls.Count + '/3, selected=' + $r6.Selected.Count + '/3)')
        foreach ($p in $r6.Problems) { Write-Output ('      ' + $p) }
        $failures++
    }

    # CONTROL 7 (CONTRACT): the ARGUMENT CONTRACT itself, which controls 1-6 do not
    # touch. All six exercise the SCANNER; measured on the shipped script, `-BOGUSFLAG`
    # and a bare `-Child "<cmd>"` both still ran the plain scan and exited 0, so six
    # green controls could not distinguish "the properties hold" from "the invocation
    # was never understood". The contract is a property of the PROCESS, so this control
    # is a PROCESS control: it re-invokes THIS script as a child twice and drives BOTH
    # polarity ends.
    #   (i)  an unrecognised switch must exit 2 (could not run - never 0);
    #   (ii) the PLAIN mode must still exit 0, so (i) cannot pass by making every
    #        invocation red.
    #
    # (ii) IS HERMETIC ON PURPOSE - it scans a TEMP COPY of the fixture that controls
    # 2/6 already accept, via -Target, and never the shipped `pipeline-state.rs`. The
    # alternative (a plain child scanning the shipped tree) would couple this control
    # to the TREE's contents: a tester who has just mutated `pipeline-state.rs` to
    # prove the bare run's reddening would see `-SelfTest` redden for a reason that has
    # nothing to do with the argument contract, and could not tell "the instrument is
    # broken" from "this worktree is mid-proof". With the temp target, `-SelfTest`
    # speaks ONLY about the INSTRUMENT (every control is a fixture), and the BARE run
    # is the one that speaks about the tree - CI runs both as separate steps and the
    # suite row F-23(a) asserts the bare leg's exit 0.
    # (ii) also proves the contract does not OVER-refuse: `-Target` is a legitimate
    # plain-mode argument and must be ACCEPTED, not swept up by the rule above.
    $c7Target = Join-Path ([System.IO.Path]::GetTempPath()) ('fredo-seam-pristine-' + [Guid]::NewGuid().ToString('N') + '.txt')
    $c7Bad = $null
    $c7Plain = $null
    $c7Why = ''
    try {
        [System.IO.File]::WriteAllLines($c7Target, [string[]]$fixture)
    } catch {
        $c7Why = ('the pristine target could not be written: ' + $_.Exception.Message)
    }
    if ($c7Why -eq '') {
        $c7Bad = Invoke-SelfChild -ArgumentList @('-BOGUSFLAG')
        $c7Plain = Invoke-SelfChild -ArgumentList @('-Target', $c7Target)
    }
    # Always attempted (a no-op when the write never happened), so a failed write path
    # cannot leave a temp file behind either.
    try { Remove-Item -LiteralPath $c7Target -Force -ErrorAction SilentlyContinue } catch { }
    if ($null -eq $c7Bad) {
        Write-Output ('  CONTROL 7 (CONTRACT): FAIL (' + $c7Why + ')')
        $failures++
    } elseif ((-not $c7Bad.Ok) -or (-not $c7Plain.Ok)) {
        Write-Output ('  CONTROL 7 (CONTRACT): FAIL (the child could not be run: unknown-switch=' + $c7Bad.Why + '; plain=' + $c7Plain.Why + ')')
        $failures++
    } elseif (($c7Bad.Code -eq 2) -and ($c7Plain.Code -eq 0)) {
        Write-Output '  CONTROL 7 (CONTRACT): an unrecognised switch exits 2 and a plain -Target scan of a pristine copy still exits 0 - PASS'
    } else {
        Write-Output ('  CONTROL 7 (CONTRACT): FAIL (unknown-switch exit=' + $c7Bad.Code + ' expected 2; plain exit=' + $c7Plain.Code + ' expected 0)')
        # Name what the unknown-switch child actually did: on the pre-repair script it
        # ran the plain scan and printed its banner, which is the false green this
        # control exists to catch. One line, so a red stays readable.
        foreach ($cl in ($c7Bad.Out -split "`n")) {
            if ([string]::IsNullOrWhiteSpace($cl)) { continue }
            Write-Output ('      unknown-switch child said: ' + $cl.Trim())
            break
        }
        $failures++
    }

    if ($failures -eq 0) {
        Write-Output 'SELFTEST: PASS (all seven controls passed)'
        exit 0
    }
    Write-Output ('SELFTEST: FAIL ({0} control failure(s))' -f $failures)
    exit 1
}
# ---- -CiPatch run ------------------------------------------------------------

if ($CiPatch) {
    Write-Output '=== check-ports-seam : CiPatch (staged CI change) ==='
    $failures = 0

    # The staged-patch controls are polarity checks on the PREDICATES, on the READER
    # that feeds them and on the BRANCH decisions the mode takes, all built from
    # in-memory fixtures so they hold even before the pending file exists.
    if ($SelfTest) {
        $ctlFail = 0
        $shippedFixture = @(
            'jobs:',
            '  paths:',
            '      filters: |',
            '        docs:',
            "          - 'docs/**'",
            "          - '.opencode/scripts/check-navigation-prose-retired.ps1'",
            "          - '.github/workflows/validate.yml'",
            '  docs-validate:',
            '    steps:',
            '      - name: Navigation prose absence guard',
            '        run: pwsh -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1',
            '      - name: Navigation prose absence guard (self-test)',
            '        run: pwsh -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1 -SelfTest',
            '  rust-validate:',
            '    steps: []'
        )
        $patched = New-PatchedWorkflow -Lines $shippedFixture
        if ($null -eq $patched) {
            Write-Output '  CIPATCH CONTROL 1 (GREEN/GREEN): FAIL - the rebuild returned $null on a fixture carrying the anchors'
            exit 1
        }
        $fPatched = Test-F23 -Lines $patched
        $fShipped = Test-F23 -Lines $shippedFixture
        if ($fPatched.Count -eq 4 -and $fShipped.Count -eq 0) {
            Write-Output '  CIPATCH CONTROL 1 (GREEN/GREEN): the predicate reads 4/4 on a correctly patched text and 0/4 on the shipped text - PASS'
        } else {
            Write-Output ('  CIPATCH CONTROL 1 (GREEN/GREEN): FAIL (patched=' + $fPatched.Count + '/4, shipped=' + $fShipped.Count + '/4)')
            $ctlFail++
        }

        # RED: one filter entry removed from an otherwise-correct pending text.
        $dropped = @()
        foreach ($l in $patched) {
            if ($l -match "check-ports-seam\.ps1'\s*$") { continue }
            $dropped += $l
        }
        $fDropped = Test-F23 -Lines $dropped
        if ($fDropped.Count -eq 3) {
            Write-Output '  CIPATCH CONTROL 2 (RED)  : one filter entry removed reads 3/4, not 4/4 - PASS'
        } else {
            Write-Output ('  CIPATCH CONTROL 2 (RED)  : FAIL (count=' + $fDropped.Count + '/4, expected 3)')
            $ctlFail++
        }

        # RED (doc claim): a doc claiming "CI-wired in" against a guard-free
        # workflow is the round-1 defect replayed - it must be caught.
        $badDoc = 'the guard is CI-wired in docs-validate with the two docs filter entries'
        $d1 = Test-DocClaim -WorkflowLines $shippedFixture -SkillText $badDoc
        $goodDoc = 'the guard is not yet CI-wired; the wiring is staged at .opencode/skills/pipeline-state/validate-yml-pending-3200.yml and requires pending human application'
        $d2 = Test-DocClaim -WorkflowLines $shippedFixture -SkillText $goodDoc
        # A SECOND good-doc control, in the WIRED state: the pending sentence the
        # fix plan asks for contains the phrase "not yet CI-wired in ..." - so the
        # negation-aware detector must not read that correct sentence as the
        # round-1 defect.  This is the control for the detector itself.
        $negatedIn = 'the guard is not yet CI-wired in docs-validate; the wiring is staged at .opencode/skills/pipeline-state/validate-yml-pending-3200.yml and requires pending human application'
        $d2b = Test-DocClaim -WorkflowLines $shippedFixture -SkillText $negatedIn
        $d3 = Test-DocClaim -WorkflowLines $patched -SkillText 'the guard is CI-wired in docs-validate'
        if ((-not $d1.Ok) -and $d2.Ok -and $d2b.Ok -and $d3.Ok) {
            Write-Output '  CIPATCH CONTROL 3 (RED)  : a doc claiming CI-wired against an unwired workflow is caught; pending / negated-pending / wired forms are accepted - PASS'
        } else {
            Write-Output ('  CIPATCH CONTROL 3 (RED)  : FAIL (claim-against-unwired ok=' + $d1.Ok + ' [must be False]; pending-form ok=' + $d2.Ok + '; negated-pending ok=' + $d2b.Ok + '; wired-form ok=' + $d3.Ok + ')')
            $ctlFail++
        }

        # CONTROL 4 (READER): the measured defect, pinned where it happened. Controls
        # 1-3 assert COUNTS on the far side of `Test-F23`, and a reader that returned
        # NOTHING satisfied the 0/4 side of control 1 while the 4/4 side failed - which
        # is how a wrapped line array reached a wired tree and was reported as "the
        # workflow moved". This control asserts the ELEMENTS the reader returns, in both
        # directions, through the SAME normaliser the predicate uses (`Get-LineList`):
        #   - the patched text yields 2 job lines naming the guard (the check AND its
        #     -SelfTest step), 1 docs-filter entry naming the guard and 1 naming
        #     pipeline-state.rs, and NO non-string element (a reinstated wrap would make
        #     that last count 1 - the exact shape that read 0/4);
        #   - the UNPATCHED text yields NONE of them, so a reader that simply returned
        #     the whole file cannot pass either.
        $rJob = @(Get-LineList (Get-JobLines -Lines $patched -JobName 'docs-validate'))
        $rDocs = @(Get-LineList (Get-FilterEntries -Lines $patched -Name 'docs'))
        $rGuardSteps = @($rJob | Where-Object { $_ -match 'check-ports-seam\.ps1' }).Count
        $rGuardEntries = @($rDocs | Where-Object { $_ -match 'check-ports-seam\.ps1' }).Count
        $rStateEntries = @($rDocs | Where-Object { $_ -match 'pipeline-state\.rs' }).Count
        $rTreeEntries = @($rDocs | Where-Object { $_ -match '\.opencode/scripts/pipeline/\*\*' }).Count
        $rNonStrings = @(($rJob + $rDocs) | Where-Object { $_ -isnot [string] }).Count
        $sJob = @(Get-LineList (Get-JobLines -Lines $shippedFixture -JobName 'docs-validate'))
        $sDocs = @(Get-LineList (Get-FilterEntries -Lines $shippedFixture -Name 'docs'))
        $sGuard = @($sJob | Where-Object { $_ -match 'check-ports-seam\.ps1' }).Count +
                  @($sDocs | Where-Object { $_ -match 'check-ports-seam\.ps1' }).Count
        if (($rGuardSteps -eq 2) -and ($rGuardEntries -eq 1) -and ($rStateEntries -eq 1) -and ($rTreeEntries -eq 1) -and ($rNonStrings -eq 0) -and ($sGuard -eq 0)) {
            Write-Output '  CIPATCH CONTROL 4 (READER) : the reader returns the LINES it means (2 guard steps, 1 guard entry, 1 shim entry, 1 tree entry, 0 non-strings; 0 on the unpatched text) - PASS'
        } else {
            Write-Output ('  CIPATCH CONTROL 4 (READER) : FAIL (guard steps=' + $rGuardSteps + '/2, guard entries=' + $rGuardEntries + '/1, shim entries=' + $rStateEntries + '/1, tree entries=' + $rTreeEntries + '/1, non-strings=' + $rNonStrings + '/0, unpatched=' + $sGuard + '/0)')
            $ctlFail++
        }

        # CONTROL 5 (BRANCHES): every decision the real run can take, driven on
        # in-memory fixtures - because a fix that made `-CiPatch` ALWAYS say "already
        # applied" would be the false green this whole task exists to kill.
        #   APPLIED  - a fully wired text reads 4/4 (=> the NO-OP / "staged file is now
        #              redundant" path, exit 0). This tree's shipped workflow is that
        #              text: reading 0/4 here was the measured defect.
        #   PENDING  - the pre-patch text reads 0/4 and STILL rebuilds: the staging path,
        #              never the error path.
        #   ERROR    - a text that LOST an insert anchor (the nav-guard `-SelfTest` run
        #              line) must make the rebuild return $null - the exit-2 "the
        #              workflow moved" path, so the error branch stays reachable.
        #   COMMENTS - the pre-patch text with a `#` comment and a blank line between the
        #              nav-guard filter entry and the validate.yml entry must STILL
        #              rebuild: the shipped filter carries exactly such a comment
        #              (validate.yml:69-74), and treating it as "not an entry" was the
        #              second false "moved" claim.
        $anchorless = @()
        foreach ($l in $shippedFixture) {
            if ($l -match 'check-navigation-prose-retired\.ps1\s+-SelfTest\s*$') { continue }
            $anchorless += $l
        }
        $commented = @()
        foreach ($l in $shippedFixture) {
            $commented += $l
            if ($l -match "^\s*-\s*'\.opencode/scripts/check-navigation-prose-retired\.ps1'\s*$") {
                $commented += '          # the guard must run on any PR that changes its subject'
                $commented += ''
            }
        }
        $appliedBranch = ((Test-F23 -Lines $patched).Count -eq 4)
        $pendingBranch = ((Test-F23 -Lines $shippedFixture).Count -eq 0) -and ($null -ne (New-PatchedWorkflow -Lines $shippedFixture))
        $errorBranch = ($null -eq (New-PatchedWorkflow -Lines $anchorless))
        $commentTolerant = ($null -ne (New-PatchedWorkflow -Lines $commented))
        if ($appliedBranch -and $pendingBranch -and $errorBranch -and $commentTolerant) {
            Write-Output '  CIPATCH CONTROL 5 (BRANCHES): APPLIED reads 4/4, PENDING reads 0/4 + rebuilds, ERROR (anchor lost) rebuilds $null, and the comment-bearing text still rebuilds - PASS'
        } else {
            Write-Output ('  CIPATCH CONTROL 5 (BRANCHES): FAIL (applied=' + $appliedBranch + ' [need True], pending=' + $pendingBranch + ' [need True], error=' + $errorBranch + ' [need True], comment-tolerant=' + $commentTolerant + ' [need True])')
            $ctlFail++
        }

        if ($ctlFail -eq 0) {
            Write-Output 'CIPATCH SELFTEST: PASS (all five staged-patch controls passed)'
            exit 0
        }
        Write-Output ('CIPATCH SELFTEST: FAIL ({0} control failure(s))' -f $ctlFail)
        exit 1
    }

    $root = Find-RepoRoot
    if ([string]::IsNullOrWhiteSpace($root)) {
        Write-Output 'ERROR: could not locate the repository root (no .github/workflows/validate.yml above the script or the cwd)'
        exit 2
    }
    $shippedPath = Join-Path $root '.github/workflows/validate.yml'
    if ([string]::IsNullOrWhiteSpace($PendingPath)) {
        $PendingPath = Join-Path $root '.opencode/skills/pipeline-state/validate-yml-pending-3200.yml'
    }
    $skillPath = Join-Path $root '.opencode/skills/pipeline-state/SKILL.md'

    # ABSENCE IS A FAILURE, NOT A SKIP. Round 1's whole defect was a claim that a
    # file existed; a mode that shrugged at its absence would be the same defect
    # with a receipt attached.
    #
    # ORDER IS LOAD-BEARING: the shipped workflow is read FIRST, because once the
    # human APPLIES the staged file (HD1 option A) the staged copy is redundant and
    # a correct tree deletes it - so the pending file is required only while the
    # patch is still PENDING. Requiring it unconditionally would make the correct
    # post-application tree fail with "the staged workflow is ABSENT".
    if (-not (Test-Path -LiteralPath $shippedPath -PathType Leaf)) {
        Write-Output ('ERROR: the shipped workflow is absent: ' + $shippedPath)
        exit 2
    }
    $shippedLines = @([System.IO.File]::ReadAllLines($shippedPath) | ForEach-Object { $_ })
    $shippedF = Test-F23 -Lines $shippedLines
    $alreadyApplied = ($shippedF.Count -eq 4)

    if ((-not $alreadyApplied) -and (-not (Test-Path -LiteralPath $PendingPath -PathType Leaf))) {
        Write-Output ('ERROR: the staged workflow is ABSENT: ' + $PendingPath)
        Write-Output '       absence is a FAILURE, not a skip - the staged deliverable does not exist'
        Write-Output '       (and the shipped workflow is not 4/4, so the patch is still PENDING)'
        exit 2
    }
    if (-not (Test-Path -LiteralPath $PendingPath -PathType Leaf)) {
        Write-Output ('PENDING : (none - already applied, shipped workflow is 4/4)')
        $pendingLines = $shippedLines
    } elseif ($alreadyApplied) {
        # APPLIED + a staged file still on disk: the staged copy is a HISTORICAL
        # artefact (it predates this landing's third filter entry), so it is REDUNDANT
        # by definition - the shipped workflow already carries every fact. Judging the
        # shipped state by a stale copy would redden a correctly-wired tree, which is
        # the same false-red the exact-match leg is a NO-OP for. The real subject of
        # the F-23 legs is therefore the SHIPPED text; the staged file is named as
        # ignored, never silently skipped.
        Write-Output ('PENDING : ' + $PendingPath + ' (IGNORED - the shipped workflow is already 4/4, so the staged copy is redundant)')
        $pendingLines = $shippedLines
    } else {
        $pendingLines = @([System.IO.File]::ReadAllLines($PendingPath) | ForEach-Object { $_ })
        $sha256 = 'unavailable'
        try {
            $sha = [System.Security.Cryptography.SHA256]::Create()
            $fs = [System.IO.File]::OpenRead($PendingPath)
            try { $sha256 = ([System.BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() } finally { $fs.Dispose(); $sha.Dispose() }
        } catch { $sha256 = 'unavailable' }
        Write-Output ('PENDING : ' + $PendingPath + ' sha256=' + $sha256)
    }
    Write-Output ('SHIPPED : ' + $shippedPath)

    # (iii) EXACT MATCH, EOL-insensitively, against a REBUILD from the shipped text.
    #
    # THE ALREADY-APPLIED CASE, handled before the compare and NOT as a failure:
    # once the human copies the staged file over `.github/workflows/validate.yml`
    # (HD1 option A), the SHIPPED workflow itself becomes 4/4 and a rebuild from it
    # would expect six MORE lines - reddening a tree where the human did exactly
    # what was asked. So a shipped text that already satisfies F-23(c) is reported
    # as APPLIED and the exact-match leg is a NO-OP.
    if ($alreadyApplied) {
        Write-Output 'EXACT MATCH vs shipped validate.yml + 3 coupled edits: NO-OP (already applied - the shipped workflow itself is 4/4)'
        Write-Output '       the staged file is now redundant; delete it as part of the application'
    } else {
        $expected = New-PatchedWorkflow -Lines $shippedLines
        if ($null -eq $expected) {
            Write-Output 'ERROR: the shipped validate.yml does not carry the anchors this patch inserts at'
            Write-Output '       (the nav-guard filter entry, its validate.yml neighbour, or its -SelfTest run line)'
            Write-Output '       - the workflow moved; rebuild the staged file instead of staging a stale copy'
            exit 2
        }
        $expN = ConvertTo-NormalizedLines -Lines $expected
        $penN = ConvertTo-NormalizedLines -Lines $pendingLines
        $shpN = ConvertTo-NormalizedLines -Lines $shippedLines
        $exact = ($expN.Count -eq $penN.Count)
        $firstDiff = -1
        $limit = [Math]::Min($expN.Count, $penN.Count)
        for ($i = 0; $i -lt $limit; $i++) {
            if ($expN[$i] -ne $penN[$i]) { $firstDiff = $i; break }
        }
        if ($firstDiff -ge 0) { $exact = $false }
        if ($exact) {
            $inserted = $expN.Count - $shpN.Count
            Write-Output ('EXACT MATCH vs shipped validate.yml + 3 coupled edits: OK (' + $expN.Count + ' lines, ' + $inserted + ' inserted)')
        } else {
            $failures++
            Write-Output ('EXACT MATCH vs shipped validate.yml + 3 coupled edits: FAIL (pending ' + $penN.Count + ' lines, expected ' + $expN.Count + ')')
            if ($firstDiff -ge 0) {
                Write-Output ('       first difference at line ' + ($firstDiff + 1))
                Write-Output ('         expected: ' + $expN[$firstDiff])
                Write-Output ('         pending : ' + $penN[$firstDiff])
            } else {
                Write-Output '       the line prefix agrees - the pending text differs in LENGTH only (a missing or extra tail line)'
            }
        }
    }

    # (iv) The F-23(c) predicate, BOTH directions. The 0/4 is the reddening
    # control: a predicate reading 4/4 on both texts would test nothing.
    $fPending = Test-F23 -Lines $pendingLines
    $fShipped = Test-F23 -Lines $shippedLines
    Write-Output ('F-23(c) on PENDING : ' + $fPending.Count + '/4 pending')
    foreach ($k in $fPending.Facts.Keys) {
        Write-Output ('       ' + $(if ($fPending.Facts[$k]) { 'ok  ' } else { 'MISS' }) + ' ' + $k)
    }
    # The label is state-dependent ON PURPOSE: printing "(reddening control)" beside a
    # 4/4 on an APPLIED tree is the kind of self-contradicting receipt this mode exists
    # to stop emitting. While pending, 0/4 on the shipped text IS the reddening control;
    # once applied, the shipped text is the patched text, so the control is the in-memory
    # fixture pair (CIPATCH CONTROL 1/5) and this line says so.
    if ($alreadyApplied) {
        Write-Output ('F-23(c) on SHIPPED : ' + $fShipped.Count + '/4 shipped (applied: this text IS the patched text; the reddening control is the in-memory fixture pair)')
    } else {
        Write-Output ('F-23(c) on SHIPPED : ' + $fShipped.Count + '/4 shipped (reddening control)')
    }
    if ($alreadyApplied) {
        # The reddening control has no subject once the patch is applied: the
        # shipped text IS the patched text, so 4/4 on both is correct here and
        # asserting 0/4 would redden a correctly-applied tree. The control is then
        # carried by the CIPATCH SELFTEST in-memory fixtures instead, which still
        # run on the shipped shape and still have a guard-free text to read 0/4 on.
        if ($fPending.Count -ne 4) { $failures++ }
        if ($fShipped.Count -ne 4) { $failures++ }
        Write-Output '       (already applied: 4/4 on both is the correct reading; the reddening control is the in-memory fixture pair)'
    } else {
        if ($fPending.Count -ne 4) { $failures++ }
        if ($fShipped.Count -ne 0) { $failures++ }
    }

    # (v) The doc-claim invariant, both directions. Read against the SHIPPED
    # workflow - that is the state of the tree today, so the skill must describe
    # today. `-PendingPath` does not move this leg's subject.
    $skillText = ''
    if (Test-Path -LiteralPath $skillPath -PathType Leaf) {
        $skillText = [System.IO.File]::ReadAllText($skillPath)
    } else {
        Write-Output ('DOC CLAIM: UNREADABLE - no skill text at ' + $skillPath)
        $failures++
    }
    $doc = Test-DocClaim -WorkflowLines $shippedLines -SkillText $skillText
    $claimWord = if ($doc.ClaimsWired) { 'wired' } elseif ($doc.ClaimsPending) { 'pending' } else { 'neither' }
    if ($doc.Ok) {
        Write-Output ('DOC CLAIM: ' + $claimWord + ' (matches the workflow)')
    } else {
        $failures++
        Write-Output ('DOC CLAIM: MISMATCH (skill claims "' + $claimWord + '"; ' + $doc.Detail + ')')
        Write-Output ('       - SKILL.md names the staged path : ' + $doc.NamesPath + ' (expected True while pending)')
        Write-Output ('       - SKILL.md says the wiring is pending : ' + $doc.ClaimsPending + ' (expected True while pending)')
        Write-Output ('       - SKILL.md makes an AFFIRMATIVE "CI-wired in" claim : ' + $doc.ClaimsWired + ' (expected False while pending)')
        Write-Output '       -> this is an ST-5b (SKILL.md) finding, not a guard defect: the guard is reporting that'
        Write-Output '          the doc and the shipped workflow disagree.'
    }

    Write-Output ''
    if ($failures -eq 0) {
        Write-Output 'CI PATCH: PASS'
        exit 0
    }
    Write-Output ('CI PATCH: FAIL (' + $failures + ' check(s) failed)')
    exit 1
}

# ---- -Ac3Trace run -----------------------------------------------------------

if ($Ac3Trace) {
    Write-Output '=== check-ports-seam : Ac3Trace (GIT_TRACE2_EVENT receipt) ==='

    if ([string]::IsNullOrWhiteSpace($Child)) {
        Write-Output 'ERROR: -Ac3Trace requires -Child "<command>" (the state-machine invocation to trace)'
        exit 2
    }

    $scratch = Join-Path ([System.IO.Path]::GetTempPath()) ('fredo-ac3trace-' + [Guid]::NewGuid().ToString('N'))
    [void](New-Item -ItemType Directory -Path $scratch -Force)
    $measuredTrace = Join-Path $scratch 'measured.trace2.json'
    $controlTrace = Join-Path $scratch 'control.trace2.json'
    $classTrace = Join-Path $scratch 'classify.trace2.json'

    # ORDER: the INSTRUMENT is proven before its measurement is interpreted. A
    # broken probe and "git genuinely did not run" both produce an absent trace
    # file, and only the control separates them - so the control runs first and
    # its failure stops the run before any number is attributed to the action.
    #
    # `$null = ...` rather than `| Out-Null`. NOT a style choice: the `-Child`
    # argument head is an example a caller copies from the skill, and every role's
    # sandbox carries the compound-command deny family (`*|*` -> deny), so a pipe
    # in the suggested invocation would make it refusable.
    $ctrlChild = '$null = git rev-parse --show-toplevel' + "`r`n" + '$null = git rev-parse --show-toplevel'
    $ctrl = Invoke-TracedChild -CommandLine $ctrlChild -TracePath $controlTrace -TimeoutSecs 120
    if (-not $ctrl.Ok -or -not $ctrl.Bounded) {
        Write-Output ('CONTROL: could not run the two-call control (' + $ctrl.Why + ') - the instrument is unproven')
        Write-Output ('EVIDENCE DIR: ' + $scratch)
        exit 2
    }
    $ctrlStarts = Get-Trace2Starts -TracePath $controlTrace
    $ctrlRoot = 0
    foreach ($s in $ctrlStarts.Starts) { if ((Get-GitClass -Argv $s.Argv) -eq 'root-resolution') { $ctrlRoot++ } }
    Write-Output ('CONTROL: 2 deliberate calls -> ' + $ctrlRoot + ' (expected 2)')
    if ($ctrlRoot -ne 2) {
        Write-Output 'AC3: FAIL - the instrument is vacuous (two deliberate root-resolution calls did not read 2)'
        Write-Output ('EVIDENCE DIR: ' + $scratch)
        exit 2
    }

    # --- Classification control: the `-C` vs no-`-C` split --------------------
    # This is the half that catches a GIT_TRACE-only mistake. One bare call must
    # land root-resolution; one `-C <path>` call must land identity-probe.
    $repoDir = (Get-Location).Path
    $classChild = '$null = git rev-parse --show-toplevel' + "`r`n" + ('$null = git -C "' + $repoDir + '" rev-parse --show-toplevel')
    $cls = Invoke-TracedChild -CommandLine $classChild -TracePath $classTrace -TimeoutSecs 120
    $clsRoot = 0
    $clsIdent = 0
    $clsCarriedC = $false
    if ($cls.Ok -and $cls.Bounded) {
        $clsStarts = Get-Trace2Starts -TracePath $classTrace
        foreach ($s in $clsStarts.Starts) {
            if (@($s.Argv) -contains '-C') { $clsCarriedC = $true }
            $k = Get-GitClass -Argv $s.Argv
            if ($k -eq 'root-resolution') { $clsRoot++ }
            elseif ($k -eq 'identity-probe') { $clsIdent++ }
        }
    }
    $classOk = $clsCarriedC -and ($clsRoot -eq 1) -and ($clsIdent -eq 1)
    if ($classOk) {
        Write-Output 'CLASSIFICATION CONTROL: bare -> root-resolution, -C <path> -> identity-probe (the split is REAL)'
    } else {
        Write-Output ('CLASSIFICATION LIMIT: trace2 argv did not carry the -C split on this host (bare=' + $clsRoot + ', -C=' + $clsIdent + ', -C seen in argv=' + $clsCarriedC + ')')
        Write-Output '                      the counts below are a COMBINED root-resolution + identity-probe count, not AC3''s reading'
    }

    # --- The measured leg -----------------------------------------------------
    $run = Invoke-TracedChild -CommandLine $Child -TracePath $measuredTrace -TimeoutSecs $effectiveTimeout
    if (-not $run.Ok) {
        Write-Output ('ERROR: the child could not be launched: ' + $run.Why)
        Write-Output ('EVIDENCE DIR: ' + $scratch)
        exit 2
    }
    if (-not $run.Bounded) {
        Write-Output ('ERROR: the child exceeded -TimeoutSecs ' + $effectiveTimeout + ' and was killed - the reading is incomplete')
        Write-Output ('EVIDENCE DIR: ' + $scratch)
        exit 2
    }
    Write-Output ('CHILD EXIT: ' + $run.Code)
    if (-not [string]::IsNullOrWhiteSpace($run.Out)) {
        Write-Output 'CHILD OUTPUT (first 80 lines):'
        $n = 0
        foreach ($cl in ($run.Out -split "`n")) {
            if ($n -ge 80) { Write-Output '       ...[truncated]'; break }
            Write-Output ('       ' + $cl.TrimEnd())
            $n++
        }
    }

    $measured = Get-Trace2Starts -TracePath $measuredTrace
    # THE ZERO-EQUALS-ZERO CLOSE. A trace file that was never created is NOT a
    # pass: without this, "0 root-resolution spawns" is indistinguishable from "no
    # git ran under the trace at all", and the vacuous zero would read as the
    # strongest possible result. Exit 2 = COULD NOT MEASURE, never 0 = "bounded
    # by 1". The control above has already proven the instrument works, so this
    # message is a statement about the ACTION, not about the probe.
    if (-not $measured.Exists) {
        Write-Output ('TRACE FILE: NOT CREATED (' + $measuredTrace + ')')
        Write-Output 'AC3: NOT MEASURED (exit 2) - no git process wrote a trace, so the action is'
        Write-Output '     unbounded by this instrument rather than measured at 0.'
        Write-Output ('EVIDENCE DIR: ' + $scratch)
        exit 2
    }
    Write-Output ('TRACE FILE: created (' + $measured.Starts.Count + ' git start event(s))')

    # --- Classify the measured leg -------------------------------------------
    $rootSpawns = 0
    $identSpawns = 0
    $otherProcs = 0
    foreach ($s in $measured.Starts) {
        $k = Get-GitClass -Argv $s.Argv
        if ($k -eq 'root-resolution') { $rootSpawns++ }
        elseif ($k -eq 'identity-probe') { $identSpawns++ }
        else { $otherProcs++ }
    }
    $combined = $rootSpawns + $identSpawns

    Write-Output ''
    if ($classOk) {
        Write-Output ('ROOT-RESOLUTION SPAWNS: ' + $rootSpawns)
        Write-Output ('IDENTITY-PROBE SPAWNS: ' + $identSpawns + ' (NOT counted as root resolution)')
        Write-Output ('OTHER GIT PROCS: ' + $otherProcs)
    } else {
        Write-Output ('ROOT-RESOLUTION SPAWNS: ' + $rootSpawns + ' (combined with identity probes = ' + $combined + '; see CLASSIFICATION LIMIT)')
        Write-Output ('OTHER GIT PROCS: ' + $otherProcs)
    }
    Write-Output 'CLASSIFIED ARGV (measured leg):'
    foreach ($s in $measured.Starts) {
        Write-Output ('       ' + (Get-GitClass -Argv $s.Argv).PadRight(16) + ' ' + (Format-Argv -Argv $s.Argv))
    }

    Write-Output ''
    if (-not $classOk) {
        Write-Output 'AC3: INCONCLUSIVE - the classification split could not be proven on this host; the combined count is reported, never presented as AC3''s reading'
        exit 2
    }
    if ($rootSpawns -le 1) {
        Write-Output ('AC3: PASS - root-resolution spawns ' + $rootSpawns + ' <= 1 (bound: {0,1}); the worktree identity probe was NOT counted')
        exit 0
    }
    Write-Output ('AC3: FAIL - root-resolution spawns ' + $rootSpawns + ' > 1 (the bound is {0,1})')
    exit 1
}

# ── Real run ─────────────────────────────────────────────────────────────────
#
# TWO SHAPES, one reading. TREE mode (a directory: the DEFAULT, and what CI runs)
# classifies by FILE LAYOUT. FILE mode (an explicit -Target file) keeps the
# pre-#3202 single-file brace-scoped scan the -SelfTest fixtures exercise.

$sourceFiles = @()
if ($TreeMode) {
    $sourceFiles = @(Get-ChildItem -LiteralPath $Target -Recurse -File -Filter *.rs | Sort-Object -Property FullName)
    if ($sourceFiles.Count -eq 0) {
        Write-Output ('ERROR: no machine sources under ' + $Target + ' - nothing to scan, so nothing is proven')
        exit 2
    }
    Write-Output ('Scanning: ' + $Target + ' (' + $sourceFiles.Count + ' source file(s), tree mode, RAW text mode)')
} else {
    if (-not (Test-Path -LiteralPath $Target -PathType Leaf)) {
        Write-Output ('ERROR: not found: ' + $Target)
        exit 2
    }
    $lines = [System.IO.File]::ReadAllLines($Target)
    if ($lines.Count -eq 0) {
        Write-Output ('ERROR: the target is EMPTY (' + $Target + ') - nothing to scan, so nothing is proven')
        exit 2
    }
    Write-Output ('Scanning: ' + $Target + ' (' + $lines.Count + ' lines, RAW text mode)')
    $scan = Invoke-SeamScan -Lines $lines
    if (-not $scan.Ok) {
        Write-Output ('ERROR: ' + $scan.Fatal)
        exit 2
    }
    Write-Output ('Adapter modules located: ' + (($scan.Ranges.Keys | Sort-Object) -join ', '))
    $unaccounted = @($scan.Hits | Where-Object { -not $_.Survivor })
    $survivorHits = @($scan.Hits | Where-Object { $_.Survivor })
    $spawnHits = @($scan.Spawns)
    $reach = Invoke-ReachabilityScan -Lines $lines -Struct $scan
}

if ($TreeMode) {
    $survivorHits = @()
    $unaccounted = @()
    $spawnHits = @()
    $mockLines = @()
    $adaptersSeen = @()
    foreach ($f in $sourceFiles) {
        # The FILE PATH is the structure: `src/adapters/**` is the seam,
        # `src/adapters/mock/**` is the simulated world's home.
        $rel = $f.FullName.Substring($Target.Length).TrimStart('\', '/').Replace('\', '/')
        $inAdapter = $rel -match '^adapters/'
        if ($inAdapter) { $adaptersSeen += $rel }
        $fileLines = [System.IO.File]::ReadAllLines($f.FullName)
        $r = Invoke-SeamScan -Lines $fileLines -Layout @{ InAdapter = $inAdapter }
        if (-not $r.Ok) {
            Write-Output ('ERROR: ' + $rel + ': ' + $r.Fatal)
            exit 2
        }
        foreach ($h in $r.Hits) { $h | Add-Member -NotePropertyName File -NotePropertyValue $rel -Force; }
        foreach ($h in $r.Spawns) { $h | Add-Member -NotePropertyName File -NotePropertyValue $rel -Force; }
        $unaccounted += @($r.Hits | Where-Object { -not $_.Survivor })
        $survivorHits += @($r.Hits | Where-Object { $_.Survivor })
        $spawnHits += @($r.Spawns)
        if ($rel -match '^adapters/mock/') {
            foreach ($l in $fileLines) { $mockLines += $l }
            $mockLines += ''
        }
    }
    Write-Output ('Adapter files located: ' + (($adaptersSeen | Sort-Object) -join ', '))
    $reach = Invoke-ReachabilityScan -Lines $mockLines -Struct $null -UseWholeText
}

Write-Output ''
Write-Output ('AC4  mock-predicate sites outside the adapters: ' + ($unaccounted.Count + $survivorHits.Count))
Write-Output ('     - named survivors   : ' + $survivorHits.Count + ' (expected 3)')
Write-Output ('     - UNACCOUNTED       : ' + $unaccounted.Count + ' (expected 0)')
foreach ($h in $survivorHits) {
    $where = if ($h.PSObject.Properties['File']) { $h.File + ':' } else { 'line ' }
    Write-Output ('       survivor  ' + $where + $h.Line + '  fn ' + $h.Fn + '  | ' + $h.Text)
}
foreach ($h in $unaccounted) {
    $where = if ($h.PSObject.Properties['File']) { $h.File + ':' } else { 'line ' }
    Write-Output ('       VIOLATION ' + $where + $h.Line + '  fn ' + $h.Fn + '  | ' + $h.Text)
}

Write-Output ''
Write-Output ('SM-2 raw spawn sites outside the adapters: ' + $spawnHits.Count + ' (expected 0)')
foreach ($h in $spawnHits) {
    $where = if ($h.PSObject.Properties['File']) { $h.File + ':' } else { 'line ' }
    Write-Output ('       VIOLATION ' + $where + $h.Line + '  fn ' + $h.Fn + '  | ' + $h.Text)
}

Write-Output ''
# NOTE: these locals must NOT be named `$Survivors`-variants. PowerShell variable
# names are CASE-INSENSITIVE, so naming the hit list `$survivors` silently
# OVERWRITES the expected-name set `$Survivors` - the set comparison then runs
# against the hits themselves and can never match (observed while authoring this
# guard: counts were right, the set check cried FAIL on a correct tree).
$survivorNames = @($survivorHits | ForEach-Object { $_.Fn } | Sort-Object -Unique)
$survivorSetOk = ($survivorHits.Count -eq 3) -and
                 (@($survivorNames | Where-Object { $Survivors -contains $_ }).Count -eq 3)

# AC4's SECOND LEG (F-20): the mock must be reachable AS A TRAIT IMPLEMENTATION.
# This is a separate reading from the survivor set, and the round's measured hole
# is exactly the gap between them: with `impl GithubApi for MockGithubApi` deleted
# the survivor count stayed 3 / UNACCOUNTED 0 and the guard said OK.
Write-Output ''
Write-Output ('MOCK REACHABILITY: ' + $(if ($reach.Ok) { 'OK' } else { 'FAIL' }))
Write-Output ('     - trait impls in the mock body    : ' + $reach.Impls.Count + '/3 (' + ($reach.Impls -join ', ') + ')')
Write-Output ('     - reached by select()             : ' + $reach.Selected.Count + '/3 (' + ($reach.Selected -join ', ') + ')')
if ($reach.SelectLine -ge 0) {
    Write-Output ('     - fn select at line               : ' + ($reach.SelectLine + 1))
}
foreach ($p in $reach.Problems) {
    Write-Output ('       VIOLATION ' + $p)
}

$ok = ($unaccounted.Count -eq 0) -and ($spawnHits.Count -eq 0) -and $survivorSetOk -and $reach.Ok
if ($ok) {
    Write-Output ''
    Write-Output 'PORTS SEAM: OK - the mock is an adapter, is reachable as a trait implementation, and no raw spawn escapes the seam'
    exit 0
}
if (-not $survivorSetOk) {
    Write-Output ''
    Write-Output ('PORTS SEAM: FAIL - the named-survivor set is not the expected three (' + ($survivorNames -join ', ') + ')')
}
elseif (-not $reach.Ok) {
    Write-Output ''
    Write-Output 'PORTS SEAM: FAIL - the mock is not reachable as a trait implementation (see MOCK REACHABILITY)'
}
else {
    Write-Output ''
    Write-Output 'PORTS SEAM: FAIL - see the violations above'
}
exit 1
