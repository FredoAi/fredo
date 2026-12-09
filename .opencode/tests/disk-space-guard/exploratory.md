# disk-space-guard exploratory probes

Unscripted probes for the Tester. A confirmed finding is promoted to `functional.md` as a new `F-`
case (keep the origin note); it is never fixed by editing a probe.

- Probe `-Volume Q` directly (an absent drive letter). Does it exit 2 with `measured: false` and a
  named reason, or does it invent a number? If it exits 2, STRENGTHEN F-3 with the direct
  invocation -- the plan binds the `-SelfTest` leg only because the value domain was not
  re-derivable at planning time.
- Probe `-Volume` with a value that exists but is not a filesystem volume (a UNC path, a relative
  path, an empty string). Record the exit code for each: does every unmeasurable form land on 2,
  or does one of them land on 1 (colliding with below-threshold)?
- Probe `FREDO_DISK_MIN_FREE_GB` set to a non-numeric value and to a negative value. Does the guard
  refuse (exit 2) or fall back silently? A silent fallback is a "never a silent default" break.
- Probe `-MinFreeGb -1`. Does it exit 2, or does a negative threshold compare as "always above"?
- Probe the exact-boundary case: a threshold set to the CURRENT free-space figure (read
  `freeBytes` from a first run, then pass it as `-MinFreeGb` rounded up and rounded down). Is
  "at" above the line or below it? The plan says "at/above exits 0", so equality must be 0.
- Probe `probe-machine-refs.ps1` with `-Roots` pointed at a directory with ONE file containing a
  planted guard token. Does `HIT_COUNT` read 1 and `EXAMINED_FILES` read 1? Then probe the same
  root with a file that cannot be read -- does the probe refuse rather than skip it silently?
- Probe `probe-machine-refs.ps1` with `-Roots` pointed at `.opencode/scripts` (the scripts, not the
  machine source). It SHOULD hit, because the scripts themselves spell the names -- confirm the
  probe reports hits there, which is the evidence that the product-source-only scope in F-4 is
  what makes its zero meaningful rather than the token being unfindable.
- Probe `-TargetDir` with one dir and with three. Does `largestDirs` keep its ordering by bytes,
  and does a nonexistent dir contribute 0 bytes or refuse? A 0-byte dir that reads as a real one
  is the empty-pair hazard.
