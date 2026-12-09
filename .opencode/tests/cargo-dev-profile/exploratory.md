# cargo-dev-profile exploratory probes

Unscripted probes for the Tester. A confirmed finding is promoted to `functional.md` as a new `F-`
case (keep the origin note); it is never fixed by editing a probe.

- Probe `probe-profile-block.ps1 -Path <a scratch copy of Cargo.toml with `[profile.release]`
  appended>`. Does it report `PROFILE_RELEASE=1`? If it does not, the release-absence row F-1 is
  a vacuous green (the probe cannot see a release table at all).
- Probe `probe-profile-block.ps1 -Path <a scratch copy with `debug = true`>` and confirm the entry
  line reads `ENTRY table=profile.dev name=debug value=true`. Then check that F-1's wording would
  actually redden on that value rather than on a normalised one.
- Probe `probe-profile-block.ps1 -Path x -Rev origin/main` together. Both are named: does the
  probe refuse with exit 2 rather than letting one silently win?
- Probe `probe-artifact-size.ps1 -Artifact a-name-that-does-not-exist`. Does it exit 2 with the
  path named, or does it print `SIZE_BYTES=0`? A zero is the instrument defect.
- Probe `probe-artifact-size.ps1 -TargetDir <an existing dir> -ProfileName release`. If the release
  profile has never been built on this host, does the probe distinguish "the artifact is missing
  because no release build ran" from "the artifact is small"?
- Probe the two-tree pairing in F-2: if the developer's record quotes a BEFORE from the shared
  dir and an AFTER from the isolated dir, does the pair still look plausible (both are multi-GB)?
  Name the pair you actually read and say whether the row could have been satisfied by a
  mis-paired reading.
- Probe the `debug = 0` fallback condition: read the posted developer record and look for the
  failed `line-tables-only` measurement. If the record shows `debug = 0` chosen FIRST (no failed
  attempt), F-1 must redden. Say what the record actually shows.
- Probe the clippy leg with `-D warnings` on a tree that has a warm cache vs a cold one. Does a
  leg that compiles nothing still print the same exit? A green from a leg that never compiled the
  changed crate is UNVERIFIED, not PASS -- say which you were in.
