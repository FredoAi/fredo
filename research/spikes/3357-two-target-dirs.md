# #3357 Part D - can the two live Cargo target directories be collapsed to one?

**Status:** measurement spike. **Finding: NOT COLLAPSED.**
**Runs made at** commit `6abd20b8b3732da78f64a4634861464cd8bf850b` (the `spec/3357` tip at measurement
time, 2026-12-09, 15:59Z-16:59Z). Every figure below is a run's reading; the command that produced it
is named beside it, and section 8 lists them all.
**Instruments:** (a) the canonical build-output-GC dry-run receipt
`.opencode/tmp/3357/gc-dryrun.json` (generated `2026-12-09T15:59:54Z`); (b) `disk-space-guard.ps1
-Json`, an INDEPENDENT total-bytes measurement over the same two directories; (c) a read-only
process/module probe (is a `fredo.exe` live, and which `ggml-base.dll` does it map?); (d) a
write-availability probe that opens the shared dir's `ggml-base.dll` for write and immediately
releases it; (e) a filesystem probe of the machine's own `pipeline.exe` build trees, plus a read of
`pipeline-state.rs`'s resolution order.
**Headline:** the two directories are pinned by **two different constraints**, so collapsing them is
not a config change. `apps/tauri/src-tauri/target` is pinned by **cache identity** (`llama-cpp-sys-4`
hashes `OUT_DIR`, so one stable absolute path is what makes the ~30 min engine build reusable across
every worktree). `.opencode/state/cargo-target` is pinned by **write availability** (a running
`fredo.exe` maps `target\debug\ggml-base.dll`, so cargo cannot rewrite that artifact). The issue's
provisional position is **CONFIRMED**, with one refinement recorded in section 4: the write pin is
**conditional on a live instance**, and no instance was live at measurement time, so that leg's
*reproduction* could not be run this round (disclosed, with its consequence).

## 1. The question, and the rule that decides it (fixed before the first run)

The checkout writes Cargo output into two directories:

- `apps/tauri/src-tauri/target` - the shared, worktree-wide directory pinned by the repo-root
  `.cargo/config.toml` (`[build] target-dir`, lines 37-38 of that file);
- `.opencode/state/cargo-target` - the out-of-tree directory `cargo-isolated.ps1` defaults to.

**A collapse is possible only if one directory can satisfy BOTH constraints at once**, i.e. only if
the dev instance stops being built into the directory cargo writes. Because both constraints are
independent, the decision rule is:

- **NOT COLLAPSED** if either pin still holds on the measured tree;
- **COLLAPSED** only if a measured run shows both properties satisfied by a single path - and then
  this record must name the constraint that changed.

This spec changes no default and collapses nothing. This document is the deliverable.

## 2. What the two directories actually hold (measured)

| Reading | Shared `apps/tauri/src-tauri/target` | Isolated `.opencode/state/cargo-target` | Instrument |
|---|---|---|---|
| Total bytes on disk | **40,143,220,897** (37.39 GB) | **18,924,034,003** (17.62 GB) | `disk-space-guard.ps1 -Json`, `2026-12-09T~16:59Z` |
| Reclaimable bytes (GC rule) | **3,244,965,874** (3.02 GiB) | **2,091,254,373** (1.95 GiB) | canonical GC dry-run receipt, `generatedAt 2026-12-09T15:59:54Z` |
| Stale candidates (no fingerprint) | 0 | 0 | same receipt (`candidates`, `candidateBytes`) |
| `ggml-base.dll` | 1,001,472 B, last write `2026-11-15T13:56:26Z` | 1,001,472 B, last write `2026-12-09T16:13:05Z` | filesystem probe |
| `fredo_lib.lib` | **2,672,067,360** B, last write `2026-12-01T19:24:31Z` | **814,418,464** B, last write `2026-12-09T16:14:17Z` | filesystem probe |

Both directories are populated and both are LIVE (the GC receipt's `liveSetNonEmpty: true`): the
zero-candidate reading is not an empty tree, it is a tree with nothing currently orphaned. The
reclaimable bytes are therefore the `incremental/` cache in each directory, which the GC reclaims by
directory rather than by fingerprint (it has no fingerprint to intersect).

The two `fredo_lib.lib` copies are the clearest single illustration of what two directories cost: the
same artifact exists **twice, at different sizes and dates**, because Part A's `[profile.dev]` change
has been built into the isolated directory (`814,418,464` B, today) and **not yet** into the shared
one, which still carries a pre-change `2,672,067,360` B copy from `2026-12-01`. The shared copy is
**3.28x** the isolated one. Nothing reclaims either copy: both are live artifacts of their own
directory.

Totals: **59,067,254,900 bytes (55.01 GB)** of Cargo output across the two directories, against
**234,675,519,488 bytes (218.56 GB)** free on the volume at the same reading - the guard's verdict was
`belowThreshold: false` at its declared 15 GiB default.

## 3. Pin 1 - the shared directory is pinned by CACHE IDENTITY (confirmed)

`.cargo/config.toml` (repo root, **untracked on purpose**) states the mechanism in its own header and
then applies it:

- lines 5-19: `llama-cpp-sys-4`'s `build.rs` keys its CMake/Vulkan cache on a hash of `OUT_DIR`
  (`%LOCALAPPDATA%\llcb\<hash of OUT_DIR>`), and `OUT_DIR` lives under `<target>/debug/build/...`, so
  **a different `<target>` means a different hash, an empty cache entry, and a full ~30 min llama.cpp
  rebuild**;
- lines 21-33: the file is untracked precisely so that a worktree does **not** carry its own copy and
  therefore resolves this one by cargo's ancestor-directory config merge - landing every worktree on
  the SAME absolute target directory;
- lines 37-38: `[build]` / `target-dir = "apps/tauri/src-tauri/target"`.

Measured confirmation that the ancestor resolution is real on this tree: `.cargo/config.toml` exists
at `C:\Code\fredo\.cargo\config.toml` and **does not exist** in the worktree
(`C:\Code\fredo\.worktrees\3357-c\.cargo\config.toml` = False), while cargo still resolves it - the
worktree path is a descendant of the main checkout, so the main checkout's config is an ancestor of
it. That is the same mechanism the file's own header describes at lines 24-29.

Consequence: this pin is satisfied by exactly one property - **the path must be stable and absolute**.
It says nothing about which path, which is why it cannot be collapsed away by picking the other one
(a build in the isolated dir would re-hash `OUT_DIR` and re-pay the engine build).

## 4. Pin 2 - the isolated directory is pinned by WRITE AVAILABILITY (confirmed, conditional)

`cargo-isolated.ps1:7-18` states the reason and it is a different one: the running `fredo.exe` keeps
`target\debug\ggml-base.dll` **mapped**, so a cargo invocation that must rewrite that artifact fails
with `os error 32` (the file is in use). The wrapper's job is to point cargo at a directory the app
does not hold; its default is `.opencode/state/cargo-target` (`:55-58`, `:100-113`).

**What was measured this round:**

- **No live instance existed.** The process probe enumerated every process whose name matches
  `fredo*` or `pipeline*` and found **`MATCHING_PROCESS_COUNT=0`** at `2026-12-09T16:56:53Z`. The dev
  env was down, as the round intended.
- **Consequently the shared dir's DLL is writable right now**: opening
  `apps/tauri/src-tauri\target\debug\ggml-base.dll` for write returned
  **`WRITE_PROBE=WRITABLE`** (no process holds it; cargo could rewrite it at this instant).

That pair of readings is the refinement: the write pin is **conditional on a live instance**, not an
unconditional property of the path. When the app is down, the shared directory is writable and a
build there would succeed; when the app is up, it is not.

**The `os error 32` reproduction leg could NOT be run this round**, and this record says so plainly
rather than asserting it. Running it needs a live dev instance built into the shared dir - starting
one is a ~30 min engine-scale build plus an app boot, which this investigation-only sub-task does not
own (the plan serializes builds, and Part A's measurement had only just finished). **Consequence for
the leg:** the write-availability constraint is evidenced here by (i) the wrapper's own recorded
measurement (`cargo-isolated.ps1:7-18`, the failure it was written for), (ii) the dev launch path
building into the shared directory (`dev-env.ps1:823` launches
`pnpm --filter @fredo/tauri exec tauri dev` from the serving checkout, so `tauri dev`'s cargo build
resolves the same `.cargo/config.toml` target-dir), and (iii) the measured `WRITABLE` reading above,
which shows the lock exists only while an instance is live. It is **not** evidenced by a reproduced
`os error 32` this round, and the finding does not depend on one: even if the reproduction failed,
pin 1 alone forbids the collapse, because moving the dev build into the isolated directory would
re-hash `OUT_DIR` and re-pay the engine build there.

## 5. The finding: NOT COLLAPSED

**NOT COLLAPSED.** The two directories are not two spellings of one decision; they are two different
constraints that happen to be satisfied by two different paths:

| Directory | Pinning constraint | What it requires | What it forbids |
|---|---|---|---|
| `apps/tauri/src-tauri/target` | **cache identity** | one stable absolute path across every worktree, so `OUT_DIR` (and the llama CMake cache keyed on it) hashes identically | a per-worktree or per-round path (each re-pays the engine build) |
| `.opencode/state/cargo-target` | **write availability** | a directory a live `fredo.exe` does not have mapped, so cargo can rewrite `ggml-base.dll` | building the dev instance into it (the app would hold the file cargo must overwrite) |

A single directory satisfies both only if the dev instance stops being built into the directory cargo
writes - i.e. if the dev launch path itself changes (stage the dev launch outside the cargo target
dir). That is a change to how the dev instance is built and launched, not a config edit, and this spec
does not make it. **No default changed; nothing collapsed.**

## 6. The cost of the status quo (measured, not asserted)

1. **A second engine build tree.** Any directory that builds after a `Cargo.toml` edit pays its own
   ~30 min reconfigure (`llama-cpp-sys-4`'s `rerun-if-changed` on that manifest plus the `OUT_DIR`
   hash). With two live directories, both eventually pay it - once each.
2. **A second copy of the debug artifacts.** Measured above: two `fredo_lib.lib` files, `2,672,067,360`
   B and `814,418,464` B, and two `ggml-base.dll` files. After Part A the copies are no longer the
   same size (3.28x apart) because only one directory has been rebuilt since the profile change.
3. **55.01 GB of intermediate state across the two directories** at this reading, of which **5.34 GB**
   is currently reclaimable by the GC rule (3.02 GiB + 1.95 GiB) and the rest is live.
4. **A blind spot if either directory were dropped from the GC's covered set.** The isolated directory
   alone is 17.62 GB; the shared one is 37.39 GB. Covering only one would hide the larger half.

Mitigation is Part B's, not a collapse: the GC covers both and names each with its own reclaimable
bytes (the canonical receipt does exactly that: two `dirs[]` entries with their own
`reclaimableBytes`).

## 7. The live incident behind the spec - a stale `pipeline.exe` outlived a restore

This is recorded as a **measured finding**, with its evidence and its limits stated.

**The mechanism, from the code (file:line).** `pipeline-state.rs` is a shim: it locates the machine
crate's manifest and then runs `cargo run --quiet --manifest-path <manifest> -- <args>`
(`pipeline-state.rs:94-101`). The manifest is chosen by **CWD first**:
`from_cwd()` walks the process's working directory and its ancestors looking for
`.opencode/scripts/pipeline/Cargo.toml` (`:32-43`), and `find_manifest()` is
`from_cwd().or_else(from_git_root).or_else(from_script())` (`:79-81`). The child `cargo run` then
resolves `[build] target-dir` from the **same CWD's** ancestor `.cargo/config.toml` - the shared
product directory - so **which `pipeline.exe` executes is decided by where the command was run from**.

**Measured: two different `pipeline.exe` binaries exist on this checkout at the same time.**

| Path | Bytes | Last write (UTC) | SHA-256 |
|---|---|---|---|
| `.opencode/scripts/pipeline/target/debug/pipeline.exe` (crate-local) | 4,418,560 | `2026-12-09T15:10:02Z` | `43B83B017E3B779B2CFCCB754F89E572B777D31F33BF3A08F534DD7A2612DEC0` |
| `apps/tauri/src-tauri/target/debug/pipeline.exe` (shared product dir) | 4,418,560 | `2026-12-09T16:56:31Z` | `21B11C5AABF200E88AE529DC6C10DE5AF79C5206566D0E8C85351CDBF2E83ABB` |

Same size, **different hashes, different build times** - two builds of one crate from two states of
the source, sitting in two target directories. Neither is removed by a checkout or a `git restore`.

**Measured: a restore/checkout rewrites source mtimes without removing either binary.**
`.opencode/scripts/pipeline/src`'s newest file mtime was `2026-12-09T16:56:29Z` while the crate-local
binary's mtime was `2026-12-09T15:10:02Z` - the tree was rewritten 1 h 46 min after that binary was
built. (The orchestrator's `sync-spec-branch`/`align-root` work rewrote the root's tracked files at
that time.) Nothing in the restore path deletes `pipeline.exe`, and nothing rebuilds a binary whose
directory the current invocation does not resolve to.

**What the incident is, in these terms.** A restore puts the sources back; the binary built from the
earlier state stays on disk in whichever target directory it was built into; the CWD decides which
binary the next `rust-script .opencode/scripts/pipeline-state.rs` executes. When the two disagree, an
action runs against a **stale machine** while every visible artifact (the sources) says otherwise.
That is the failure the two-target-dir split makes possible, and it is a *pipeline* hazard that has
nothing to do with the product build: the machine's crate is a normal cargo crate, so it inherits the
shared `target-dir` pin AND keeps whatever crate-local `target/` an earlier invocation created.

**Limits of this record, stated plainly (G-538 honest form).** I did **not** reproduce the original
failure: it happened in a live session and left no record on disk (a repo-wide search for the literal
`pipeline.exe` finds only two unrelated TypeScript hits, and `.opencode/state/script-errors.jsonl`
carries no entry naming it), and re-running a restore to re-trigger it is not a read-only
investigation. What is measured here is the **mechanism and its residue**: the CWD-first manifest
resolution, the shared `target-dir` resolution, and two divergent binaries present simultaneously.
The incident's own confirmation must come from whoever observed it; this record supplies the
mechanism that explains it and the artifact evidence that the mechanism is live on this checkout.

**This spec does not fix it.** Part D is investigation-only: no default changed, no script changed,
nothing collapsed. The remedy (one resolution root for the machine's build, or a freshness check
before executing) belongs to a follow-up.

## 8. Provenance - every reading above, with the command that produced it

| Reading | Command | When |
|---|---|---|
| Canonical GC dry-run receipt (paths, `reclaimableBytes`, `totals`, `liveSetNonEmpty`) | `powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1` (dry run, no apply flag) writing `.opencode/tmp/3357/gc-dryrun.json` | `2026-12-09T15:59:54Z` |
| Total bytes per directory, free bytes, threshold verdict | `powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -Json -TargetDir <shared>,<isolated>` | `2026-12-09T~16:59Z` |
| Live-process census (`MATCHING_PROCESS_COUNT`), mapped `ggml-base.dll` modules, artifact sizes/mtimes, `WRITE_PROBE` | a read-only probe enumerating `Get-Process` by name, each process's `Modules`, and a `FileAccess::Write` open of the shared `ggml-base.dll` | `2026-12-09T16:56:53Z` |
| `pipeline.exe` paths, sizes, mtimes, SHA-256; `.cargo/config.toml` presence per root | a read-only filesystem probe (`Get-Item`, `Get-FileHash`, `Test-Path`) over the four candidate paths | `2026-12-09T16:58:02Z` |
| Machine crate resolution order | read `pipeline-state.rs:32-43`, `:79-81`, `:94-101` | at the measured commit |
| Shared-target pin rationale | read `.cargo/config.toml:5-19`, `:21-33`, `:37-38` | at the measured commit |
| Dev launch path | read `dev-env.ps1:823` | at the measured commit |

Every byte figure in this document is one of those runs' outputs. The two independent instruments
agree on the shape of the answer (two live directories, both populated, both reclaimable), and the
one figure they do not both report - total size versus reclaimable size - is stated separately above
rather than conflated.

*Authored by Developer*
